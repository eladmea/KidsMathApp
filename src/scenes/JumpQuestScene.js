import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import { art, glyph } from '../ui/Art';
import { celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, popStyle, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { GAPS, floorAt, newQuest, nextGap, picksNow, respawn, step } from '../logic/jumpQuest';
import { getSkill } from '../curriculum/skills';
import { content } from '../content/index';
import { t } from '../i18n/index';

// Jump Quest (ages 5-8): a short side-scrolling course. Hold ◀ ▶ to run and
// tap the jump button (or the arrow keys and space). Every bridge is a
// number line with one stone missing: three numbered platforms bob over the
// water, and the runner jumps onto the number that belongs there. A wrong
// one cracks and the runner goes back to the last flag; a pit fallen into
// twice gets a plank, and a gap fallen into twice stops bobbing. Coins
// along the way are for fun. 1 point for each bridge mended first time.
// The course's clock is real time even under ?fast, so walkthroughs can run it.
//   data: { skillId }
const GROUND_Y = 540; // the world's y = 0 on screen
const LEAD_X = 420; // where the runner sits on screen once the course scrolls
const EARTH = 300;
const PICK_H = 46;
const HERO = { key: 'jump/hero', emoji: '🐇', size: 104 };
const KEYS = { LEFT: 'left', A: 'left', RIGHT: 'right', D: 'right', SPACE: 'jump', UP: 'jump', W: 'jump' };

export default class JumpQuestScene extends BaseScene {
  static key = 'JumpQuest';
  static plays = ['JumpQuest'];
  // Its recordings for the numbers it says as each bridge is mended (services/voiceLines.js).
  static voiceGroups() {
    return ['game: jump quest'];
  }

  build({ skillId = 'math-jump-quest' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.jumpLevel || 'ones';
    this.quest = newQuest(this.levelId);
    this.pack = content('dots');
    this.phase = 'run';
    this.held = { left: new Set(), right: new Set(), jump: new Set() };
    this.floorSprites = new Map();
    this.coinSprites = new Map();
    this.signs = new Map();
    this.camX = 0;
    this.saidGap = -1;
    this.jumpTap = false;

    this.addBackdrop(0xcfeeff, { wash: 0.15 });
    this.world = this.add.container(0, GROUND_Y).setDepth(2);
    this.front = this.add.container(0, GROUND_Y).setDepth(4);
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 28 });
    this.addGameHeader(this.skill);
    this.coinBadge = this.add.container(0, 0).setDepth(30);
    this.coinBadge.add(this.add.rectangle(0, 0, 150, 58, COLORS.white, 0.85).setRounded(29));
    this.coinBadge.add(glyph(this, -38, 0, '🪙', 40));
    this.coinText = this.add.text(18, 0, '0', textStyle(32, COLORS.ink)).setOrigin(0.5);
    this.coinBadge.add(this.coinText);

    this.drawCourse();
    this.hero = this.add.container(0, 0);
    this.heroPicture = art(this, 0, -HERO.size / 2 + 4, HERO).setFlipX(true);
    this.hero.add(this.heroPicture);
    this.front.add(this.hero);
    this.tag('hero', this.hero);
    this.makeButtons();

    if (this.input.keyboard) {
      const down = (name) => () => this.press(name, 'key');
      const up = (name) => () => this.release(name, 'key');
      this.keyHandlers = Object.entries(KEYS).flatMap(([key, name]) => [
        [`keydown-${key}`, down(name)],
        [`keyup-${key}`, up(name)],
      ]);
      this.keyHandlers.forEach(([event, fn]) => this.input.keyboard.on(event, fn));
      this.events.once('shutdown', () => this.keyHandlers.forEach(([event, fn]) => this.input.keyboard.off(event, fn)));
    }
    // A finger lifted anywhere lets go of the button it held.
    const lift = (pointer) => Object.keys(this.held).forEach((name) => this.release(name, pointer.id));
    this.input.on('pointerup', lift);
    this.input.on('pointerupoutside', lift);
    this.events.once('shutdown', () => {
      this.input.off('pointerup', lift);
      this.input.off('pointerupoutside', lift);
    });

    this.narrator.say(t('jump.intro'), { show: t('jump.instructions'), force: true });
    this.updateCounter();
    this.place();
    this.report(this.snapshot());
  }

  layout() {
    const v = this.view;
    if (!this.buttons) return;
    this.buttons.left.setPosition(v.x + 110, v.bottom - 100);
    this.buttons.right.setPosition(v.x + 270, v.bottom - 100);
    this.buttons.jump.setPosition(v.right - 130, v.bottom - 110);
    // Under the header's counter.
    this.coinBadge.setPosition(1175, 205);
  }

  // ---- drawing ----
  drawCourse() {
    const { course } = this.quest;
    // Water first, so ground and stones sit over its edges.
    course.pits.forEach((pit) => {
      this.world.add(this.add.rectangle(pit.x + pit.w / 2, 40 + EARTH / 2, pit.w + 4, EARTH, 0x3d97d6));
      this.world.add(this.add.rectangle(pit.x + pit.w / 2, 46, pit.w + 4, 12, 0x8fd3ff));
    });
    course.floors.forEach((floor) => this.drawFloor(floor));
    course.gaps.forEach((gap) => {
      const sign = this.add.container(gap.x + gap.w / 2, -230);
      sign.add(this.add.circle(0, 0, 40, 0xfff6e0).setStrokeStyle(5, 0xb07a3a));
      sign.label = this.add.text(0, 2, '?', popStyle(42, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5);
      sign.add(sign.label);
      this.world.add(sign);
      this.signs.set(gap.index, sign);
    });
    course.flags.forEach((x) => this.world.add(glyph(this, x - 30, -50, '🚩', 60)));
    this.world.add(glyph(this, course.end + 120, -110, '🏰', 230));
    course.stars.forEach((coin) => {
      const sprite = glyph(this, coin.x, coin.y, '🪙', 46);
      this.tweens.add({ targets: sprite, scaleX: { from: sprite.scaleX, to: -sprite.scaleX }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.front.add(sprite);
      this.coinSprites.set(coin.id, sprite);
    });
  }

  drawFloor(floor) {
    const at = floorAt(floor, this.quest.time, this.quest.course.gaps);
    const box = this.add.container(at.x, at.y);
    const w = floor.w;
    if (floor.kind === 'ground' || floor.kind === 'stone') {
      box.add(this.add.rectangle(w / 2, EARTH / 2, w + 1, EARTH, 0xb8794a));
      box.add(this.add.rectangle(w / 2, 8, w + 1, 18, 0x7cc24a));
    }
    if (floor.kind === 'stone' || (floor.kind === 'plank' && floor.label !== undefined)) {
      // A stone of the number line, with its number.
      box.add(this.add.rectangle(w / 2, 22, w - 8, 52, 0xeee3cf).setRounded(14).setStrokeStyle(4, 0x9c8a6e));
      box.add(this.add.text(w / 2, 23, String(floor.label), popStyle(34, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5));
    } else if (floor.kind === 'plank') {
      box.add(this.add.rectangle(w / 2, 14, w + 20, 28, 0xc98b4e).setRounded(8).setStrokeStyle(4, 0x8a5a2b));
    } else if (floor.kind === 'pick') {
      box.add(this.add.rectangle(w / 2, PICK_H / 2, w, PICK_H, 0xffd36b).setRounded(14).setStrokeStyle(5, 0xc98b1e));
      box.add(this.add.text(w / 2, PICK_H / 2 + 1, String(floor.value), popStyle(32, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5));
      this.tag(`pick:${floor.gap}:${floor.value}`, box);
    } else if (floor.kind === 'ferry') {
      box.add(this.add.rectangle(w / 2, 14, w, 28, 0xa8673a).setRounded(10).setStrokeStyle(4, 0x6e4120));
      [0.2, 0.5, 0.8].forEach((k) => box.add(this.add.rectangle(w * k, 14, 6, 22, 0x6e4120)));
    } else if (floor.kind === 'ledge') {
      box.add(this.add.rectangle(w / 2, 26, w, 52, 0xb8794a).setRounded(16));
      box.add(this.add.rectangle(w / 2, 9, w, 18, 0x7cc24a).setRounded(9));
    }
    this.world.add(box);
    this.floorSprites.set(floor.id, box);
    return box;
  }

  makeButtons() {
    const make = (name, emoji, size) => {
      const button = this.add.container(0, 0).setDepth(30);
      const disc = this.add.circle(0, 0, size, COLORS.white, 0.82).setStrokeStyle(5, 0x4a6fe3);
      button.add(disc);
      button.add(glyph(this, 0, 0, emoji, size * 0.95));
      disc.setInteractive();
      disc.on('pointerdown', (pointer) => this.press(name, pointer.id));
      disc.on('pointerout', (pointer) => this.release(name, pointer.id));
      this.tag(name, disc);
      button.disc = disc;
      return button;
    };
    this.buttons = { left: make('left', '◀️', 66), right: make('right', '▶️', 66), jump: make('jump', '⬆️', 84) };
    this.layout();
  }

  press(name, who) {
    this.held[name].add(who);
    // A tap shorter than a frame still jumps.
    if (name === 'jump') this.jumpTap = true;
    const button = this.buttons[name];
    if (who !== 'key') button.setScale(0.92);
  }

  release(name, who) {
    if (!this.held[name].delete(who)) return;
    if (!this.held[name].size) this.buttons[name].setScale(1);
  }

  keys() {
    return { left: this.held.left.size > 0, right: this.held.right.size > 0, jump: this.held.jump.size > 0 || this.jumpTap };
  }

  // Moves the course under the camera and the runner over it.
  place() {
    const { quest } = this;
    const p = quest.player;
    const v = this.view;
    // The course's start stays at the screen's left edge, its castle at the right.
    const target = Math.max(-v.x, Math.min(p.x - LEAD_X, quest.course.end + 400 - v.right));
    this.camX += (target - this.camX) * 0.18;
    if (Math.abs(target - this.camX) > 600) this.camX = target;
    this.world.x = -this.camX;
    this.front.x = -this.camX;
    this.hero.setPosition(p.x, p.y);
    // The picture faces left.
    this.heroPicture.setFlipX(p.facing > 0);
    const up = p.on === null;
    this.heroPicture.setAngle(up ? -8 * p.facing : 0);
    const keys = this.keys();
    const running = !up && keys.left !== keys.right;
    this.heroPicture.setY(-HERO.size / 2 + 4 - (running ? Math.abs(Math.sin(quest.time * 14)) * 6 : 0));
    quest.course.floors.forEach((floor) => {
      if (floor.kind !== 'pick' && floor.kind !== 'ferry') return;
      const sprite = this.floorSprites.get(floor.id);
      if (!sprite || sprite.dropping) return;
      const at = floorAt(floor, quest.time, quest.course.gaps);
      sprite.setPosition(at.x, at.y);
      if (floor.crackAt !== undefined && !floor.gone) sprite.setAngle(Math.sin(quest.time * 60) * 4);
    });
  }

  updateCounter() {
    const solved = this.quest.course.gaps.filter((g) => g.solved).length;
    this.setCounter(Math.min(solved + 1, GAPS), GAPS, this.quest.score);
  }

  // ---- playing ----
  update(time, delta) {
    if (!this.built || this.phase !== 'run') return;
    const events = step(this.quest, this.keys(), Math.min(delta, 100) / 1000);
    this.jumpTap = false;
    this.place();
    events.forEach((e) => this.handle(e));
    // The first bridge says what to do as the runner reaches it.
    const gap = nextGap(this.quest);
    if (gap && gap.index > this.saidGap && this.quest.player.x > gap.x - 520) {
      this.saidGap = gap.index;
      if (gap.index === 0) this.narrator.say(t('jump.say.gap'), { force: true });
      pulse(this, this.signs.get(gap.index), { to: 1.3 });
    }
    this.report(this.snapshot());
  }

  handle(event) {
    const { quest } = this;
    if (event.type === 'jump') play(this, 'kitchen-tap', { volume: 0.3, detune: 300 });
    else if (event.type === 'star') {
      const sprite = this.coinSprites.get(event.star.id);
      if (sprite) this.tweens.add({ targets: sprite, y: sprite.y - 60, alpha: 0, duration: 260, onComplete: () => sprite.destroy() });
      play(this, 'star', { volume: 0.35, detune: Math.min(event.count, 12) * 60 });
      this.coinText.setText(String(event.count));
      pulse(this, this.coinBadge, { to: 1.12 });
    } else if (event.type === 'flag') play(this, 'kitchen-tap', { volume: 0.25, detune: 700 });
    else if (event.type === 'right') this.mended(event.gap);
    else if (event.type === 'wrong') {
      play(this, 'wrong', { volume: 0.45 });
      this.narrator.say(t('jump.say.wrong'), { force: true });
    } else if (event.type === 'drop') {
      const sprite = this.floorSprites.get(event.floor.id);
      if (sprite) {
        sprite.dropping = true;
        this.tweens.add({ targets: sprite, y: 260, angle: 25, alpha: 0, duration: 500, onComplete: () => sprite.destroy() });
      }
    } else if (event.type === 'fall') this.fell();
    else if (event.type === 'help') {
      const plank = this.drawFloor(quest.course.floors[quest.course.floors.length - 1]);
      popIn(this, plank);
      this.narrator.say(t('jump.say.help'), { force: true });
    } else if (event.type === 'calm') this.narrator.say(t('jump.say.calm'), { force: true });
    else if (event.type === 'finished') this.finish();
  }

  // The right number: it slides into the gap as the missing stone.
  mended(gap) {
    const { quest } = this;
    quest.course.floors.forEach((floor) => {
      if (floor.kind !== 'pick' || floor.gap !== gap.index) return;
      const sprite = this.floorSprites.get(floor.id);
      if (!sprite) return;
      sprite.dropping = true;
      this.tweens.add({ targets: sprite, alpha: 0, y: sprite.y + 40, duration: 200, onComplete: () => sprite.destroy() });
    });
    const stone = this.drawFloor(quest.course.floors[quest.course.floors.length - 1]);
    popIn(this, stone);
    const sign = this.signs.get(gap.index);
    sign.label.setText(String(gap.answer));
    pulse(this, sign, { to: 1.3 });
    play(this, 'correct', { volume: 0.5 });
    celebrate(this, gap.x + gap.w / 2 - this.camX, GROUND_Y - 40, { count: 20 });
    this.juiceAt = this.time.now;
    speak(this.pack.say.dots.number({ number: gap.answer }));
    this.updateCounter();
  }

  fell() {
    this.phase = 'fallen';
    const p = this.quest.player;
    play(this, 'kitchen-pour', { volume: 0.4 });
    oops(this, p.x - this.camX, GROUND_Y + 20, { shake: false });
    this.tweens.add({ targets: this.hero, alpha: 0, duration: 200 });
    this.report(this.snapshot());
    this.time.delayedCall(700, () => {
      respawn(this.quest);
      this.camX = Math.max(-this.view.x, this.quest.player.x - LEAD_X);
      this.place();
      this.hero.setAlpha(1);
      popIn(this, this.hero, { duration: 240 });
      this.phase = 'run';
      this.report(this.snapshot());
    });
  }

  finish() {
    this.phase = 'done';
    play(this, 'correct', { volume: 0.5 });
    celebrate(this, 640, 360, { count: 40 });
    const big = art(this, 640, 360, { ...HERO, size: 170 }).setFlipX(true).setDepth(20);
    popIn(this, big);
    this.report(this.snapshot());
    this.time.delayedCall(1600, () => this.finishRound(this.skill.id, this.quest.score, GAPS));
  }

  snapshot() {
    const { quest } = this;
    const p = quest.player;
    const gap = nextGap(quest);
    const pit = quest.course.pits.filter((q) => !q.filled && q.x + q.w > p.x - 30).sort((a, b) => a.x - b.x)[0] || null;
    return {
      step: this.phase,
      level: this.levelId,
      x: Math.round(p.x),
      y: Math.round(p.y),
      grounded: p.on !== null,
      on: p.on === null ? null : quest.course.floors[p.on].kind,
      pit: pit && { kind: pit.kind, x: pit.x, w: pit.w, falls: pit.falls },
      gap: gap && { index: gap.index, before: gap.before, after: gap.after, answer: gap.answer, choices: gap.choices, tries: gap.tries, x: gap.x },
      picks: gap ? picksNow(quest, gap.index) : [],
      gaps: quest.course.gaps.map((g) => ({ answer: g.answer, solved: g.solved, tries: g.tries })),
      flag: quest.flag,
      coins: quest.stars,
      falls: quest.falls,
      score: quest.score,
      total: GAPS,
      end: quest.course.end,
    };
  }
}
