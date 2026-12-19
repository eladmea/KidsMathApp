import BaseScene from '../ui/BaseScene';
import Button from '../ui/Button';
import Narrator from '../ui/Narrator';
import { IdleHint } from '../ui/HintArrow';
import { glyph } from '../ui/Art';
import { bob, celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, popStyle, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { HEARTS, attack, damageOf, done, getLevel, hintWord, newBattle, score, shuffleTiles, tilesFor } from '../logic/wordBattle';
import { getSkill } from '../curriculum/skills';
import { content } from '../content/index';
import { isRtl, t } from '../i18n/index';

// Word Battle (ages 7-10): spell words from a 4 x 4 grid of letter tiles to
// battle a friendly monster. Tap tiles to build a word (tap a picked tile to
// take it back), then the sword. The word is read aloud and hits: longer
// words, gold tiles and power words (sh, ch... or a Hebrew final letter) hit
// harder; a heart tile brings a heart back. Every few turns the monster
// bonks back. The score is the hearts left after a win.
//   data: { skillId }
const TILE = 92;
const GAP = 12;
const GRID_X = 130;
const GRID_Y = 290;
const STRIP = { x: 332, y: 222, slot: 66 };
const MONSTER = { x: 1010, y: 380 };
const BAR = { x: 1010, y: 560, width: 320 };
const MONSTERS = ['👾', '🐲', '🦖', '🐙'];
const TILE_COLOURS = { plain: 0xfff6dc, gold: 0xffd23f, heart: 0xffd0e0 };

const tileX = (i) => GRID_X + TILE / 2 + (i % 4) * (TILE + GAP);
const tileY = (i) => GRID_Y + TILE / 2 + Math.floor(i / 4) * (TILE + GAP);

export default class WordBattleScene extends BaseScene {
  static key = 'WordBattle';
  static plays = ['WordBattle'];

  build({ skillId = 'lit-battle' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.battleLevel || 'builders';
    this.level = getLevel(this.levelId);
    this.pack = content('battle');
    this.match = newBattle(this.level, this.pack);
    this.phase = 'play';
    this.picked = [];
    this.tileSprites = new Map();
    this.stripSprites = [];
    this.rtl = isRtl();

    this.addBackdrop(0xe9e1ff);
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 28 });
    this.addGameHeader(this.skill);

    this.add.rectangle(GRID_X + (4 * TILE + 3 * GAP) / 2, GRID_Y + (4 * TILE + 3 * GAP) / 2, 4 * TILE + 3 * GAP + 28, 4 * TILE + 3 * GAP + 28, 0xb9a6ef).setRounded(26).setStrokeStyle(5, 0xffffff);
    this.add.rectangle(STRIP.x, STRIP.y, 520, 84, 0xffffff, 0.7).setRounded(24).setStrokeStyle(4, 0xb9a6ef);
    this.drawMonster();
    this.hearts = this.add.container(BAR.x, 648);
    this.drawHearts();

    this.attackButton = new Button(this, 700, 380, { label: '⚔️', width: 200, height: 110, fontSize: 44, color: COLORS.green, onTap: () => this.strike() }).setDepth(10);
    this.clearButton = new Button(this, 640, 530, { label: '↩️', width: 96, height: 84, fontSize: 36, color: COLORS.gray, onTap: () => this.clearWord() }).setDepth(10);
    this.shuffleButton = new Button(this, 760, 530, { label: '🔄', width: 96, height: 84, fontSize: 36, color: COLORS.primary, onTap: () => this.newLetters() }).setDepth(10);
    this.tag('attack', this.attackButton.box);
    this.tag('clear', this.clearButton.box);
    this.tag('shuffle', this.shuffleButton.box);

    this.drawTiles(true);
    this.drawStrip();

    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 9000 });
    // One line, so the voice list finds every key (services/voiceLines.js).
    const intro = this.levelId === 'masters' ? 'battle.introMasters' : 'battle.introBuilders';
    this.narrator.say(t(intro), { show: t('battle.instructions'), force: true });
    this.report(this.snapshot());
  }

  // ---- drawing ----
  drawMonster() {
    const emoji = MONSTERS[Math.floor(Math.random() * MONSTERS.length)];
    this.monster = this.add.container(MONSTER.x, MONSTER.y).setDepth(3);
    this.monster.add(this.add.ellipse(0, 112, 220, 40, 0x000000, 0.12));
    this.monsterFace = glyph(this, 0, 0, emoji, 210);
    this.monster.add(this.monsterFace);
    bob(this, this.monsterFace, { distance: 8, duration: 1600 });
    this.tag('monster', this.monster);

    this.add.rectangle(BAR.x, BAR.y, BAR.width + 12, 40, 0xffffff).setRounded(20).setStrokeStyle(4, 0x8e5ce0);
    this.barFill = this.add.rectangle(BAR.x - BAR.width / 2, BAR.y, BAR.width, 28, COLORS.red).setOrigin(0, 0.5).setRounded(14);
    this.barText = this.add.text(BAR.x, BAR.y, '', popStyle(22, COLORS.white)).setOrigin(0.5);
    if (this.level.armor) glyph(this, BAR.x + BAR.width / 2 + 36, BAR.y, '🛡️', 44);

    // Turns until the monster bonks back.
    this.countdown = this.add.container(MONSTER.x + 150, MONSTER.y - 130).setDepth(4);
    this.countdown.add(this.add.circle(0, 0, 36, 0xff8a65).setStrokeStyle(5, 0xffffff));
    this.countdown.add(glyph(this, 0, -46, '💢', 30));
    this.countdownText = this.add.text(0, 2, '', popStyle(34, COLORS.white)).setOrigin(0.5);
    this.countdown.add(this.countdownText);
    this.updateMonster();
  }

  updateMonster() {
    const m = this.match;
    this.tweens.add({ targets: this.barFill, scaleX: Math.max(0.001, m.monsterHp / m.maxHp), duration: 400 });
    this.barText.setText(`${m.monsterHp} / ${m.maxHp}`);
    this.countdownText.setText(String(m.countdown));
  }

  drawHearts() {
    this.hearts.removeAll(true);
    for (let i = 0; i < HEARTS; i++) this.hearts.add(glyph(this, (i - (HEARTS - 1) / 2) * 58, 0, '❤️', 44).setAlpha(i < this.match.hearts ? 1 : 0.2));
  }

  makeTile(tile, size = TILE) {
    const sprite = this.add.container(0, 0);
    const box = this.add.rectangle(0, 0, size, size, TILE_COLOURS[tile.kind]).setRounded(18).setStrokeStyle(4, tile.kind === 'gold' ? 0xd18b00 : 0x8e5ce0);
    sprite.add(box);
    sprite.add(this.add.text(0, 2, this.rtl ? tile.letter : tile.letter.toUpperCase(), textStyle(Math.round(size * 0.55), COLORS.ink)).setOrigin(0.5));
    if (tile.kind === 'heart') sprite.add(glyph(this, size / 2 - 16, -size / 2 + 16, '❤️', 22));
    if (tile.kind === 'gold') sprite.add(glyph(this, size / 2 - 16, -size / 2 + 16, '⭐', 22));
    sprite.box = box;
    return sprite;
  }

  // The grid: a tile for each place; new tiles pop in.
  drawTiles(first = false) {
    const fresh = [];
    this.match.tiles.forEach((tile, i) => {
      let sprite = this.tileSprites.get(tile.id);
      if (!sprite) {
        sprite = this.makeTile(tile).setPosition(tileX(i), tileY(i)).setDepth(5);
        sprite.box.setInteractive({ useHandCursor: true });
        sprite.box.on('pointerup', () => this.tapTile(tile.id));
        this.tileSprites.set(tile.id, sprite);
        fresh.push(sprite);
      }
      this.tag(`tile:${i}`, sprite.box);
      sprite.setAlpha(this.picked.includes(tile.id) ? 0.35 : 1);
    });
    const ids = new Set(this.match.tiles.map((t) => t.id));
    [...this.tileSprites.keys()].filter((id) => !ids.has(id)).forEach((id) => {
      this.tileSprites.get(id).destroy();
      this.tileSprites.delete(id);
    });
    if (fresh.length) popIn(this, fresh, { stagger: first ? 30 : 60, duration: 260 });
  }

  // The word being spelled, left to right (right to left in Hebrew), and
  // what it would do on the sword button.
  drawStrip() {
    this.stripSprites.forEach((s) => s.destroy());
    const tiles = this.pickedTiles();
    const n = tiles.length;
    this.stripSprites = tiles.map((tile, k) => {
      const place = this.rtl ? n - 1 - k : k;
      const sprite = this.makeTile(tile, 58).setPosition(STRIP.x + (place - (n - 1) / 2) * STRIP.slot, STRIP.y).setDepth(6);
      sprite.box.setInteractive({ useHandCursor: true });
      sprite.box.on('pointerup', () => this.tapTile(tile.id));
      this.tag(`picked:${k}`, sprite.box);
      return sprite;
    });
    // The last letter in its final form (Hebrew).
    if (n >= 2) {
      const last = this.stripSprites[n - 1].list[1];
      const shown = this.pack.spell(tiles.map((tile) => tile.letter));
      last.setText(this.rtl ? [...shown].at(-1) : last.text);
    }
    const ready = n >= this.match.minLetters;
    this.attackButton.setLabel(ready ? `⚔️ ${damageOf(this.match, tiles, this.pack).damage}` : '⚔️');
    this.attackButton.setEnabled(this.phase === 'play' && ready);
    this.clearButton.setEnabled(this.phase === 'play' && n > 0);
    this.shuffleButton.setEnabled(this.phase === 'play');
  }

  pickedTiles() {
    return this.picked.map((id) => this.match.tiles.find((t) => t.id === id)).filter(Boolean);
  }

  // ---- playing ----
  tapTile(id) {
    if (this.phase !== 'play') return;
    if (this.picked.includes(id)) this.picked = this.picked.filter((p) => p !== id);
    else {
      this.picked.push(id);
      play(this, 'ding', { volume: 0.25, detune: this.picked.length * 100 });
    }
    this.drawTiles();
    this.drawStrip();
    this.report({ picked: this.pickedTiles().map((tile) => tile.letter), word: this.pack.spell(this.pickedTiles().map((tile) => tile.letter)) });
  }

  clearWord() {
    if (this.phase !== 'play') return;
    this.picked = [];
    this.drawTiles();
    this.drawStrip();
    this.report({ picked: [], word: '' });
  }

  strike() {
    if (this.phase !== 'play') return;
    const result = attack(this.match, this.picked, this.pack);
    if (result.type === 'short') return this.narrator.say(t('battle.short'), { force: true });
    if (result.type === 'used') {
      this.narrator.say(t('battle.used'), { force: true });
      return this.report({ ...this.snapshot(), last: result });
    }
    if (result.type === 'notWord') {
      oops(this, STRIP.x, STRIP.y, { shake: false });
      play(this, 'wrong', { volume: 0.4 });
      this.stripSprites.forEach((s) => this.tweens.add({ targets: s, x: s.x + 10, duration: 50, yoyo: true, repeat: 3 }));
      this.narrator.say(t('battle.notWord'), { force: true });
      this.updateMonster();
      return this.afterTurn(result);
    }
    // A hit: the letters fly at the monster.
    this.phase = 'busy';
    speak(this.pack.say.battle.word({ word: result.word }), { force: true });
    play(this, 'correct', { volume: 0.5 });
    const fliers = this.stripSprites;
    this.stripSprites = [];
    this.picked = [];
    fliers.forEach((s, k) => this.tweens.add({ targets: s, x: MONSTER.x, y: MONSTER.y, scale: 0.4, alpha: 0.2, delay: k * 50, duration: 360, ease: 'Quad.easeIn', onComplete: () => s.destroy() }));
    this.time.delayedCall(360 + fliers.length * 50, () => this.landHit(result));
    this.drawTiles();
    this.drawStrip();
    this.report({ ...this.snapshot(), step: 'busy', last: result });
    return null;
  }

  landHit(result) {
    this.tweens.add({ targets: this.monster, x: MONSTER.x + 24, duration: 60, yoyo: true, repeat: 2 });
    if (this.monsterFace.setTint) {
      this.monsterFace.setTint(0xff9999);
      this.time.delayedCall(240, () => this.monsterFace.clearTint());
    }
    const big = result.power || result.gold;
    const hit = this.add.text(MONSTER.x, MONSTER.y - 110, `−${result.damage}`, popStyle(big ? 72 : 56, big ? COLORS.yellow : COLORS.white, { stroke: '#8e5ce0', strokeThickness: 8 })).setOrigin(0.5).setDepth(20);
    popIn(this, hit);
    this.tweens.add({ targets: hit, y: hit.y - 60, alpha: 0, delay: 600, duration: 500, onComplete: () => hit.destroy() });
    if (big) celebrate(this, MONSTER.x, MONSTER.y, { count: 16 });
    this.updateMonster();
    if (result.healed) {
      this.drawHearts();
      pulse(this, this.hearts, { to: 1.2 });
    }
    if (result.type === 'won') return this.finish(true);
    this.phase = 'play';
    this.drawStrip();
    return this.afterTurn(result);
  }

  newLetters() {
    if (this.phase !== 'play') return;
    this.picked = [];
    const result = shuffleTiles(this.match);
    this.narrator.say(t('battle.shuffle'), { force: true });
    this.drawTiles();
    this.drawStrip();
    this.updateMonster();
    this.afterTurn(result);
  }

  // After the child's turn: the monster may bonk back.
  afterTurn(result) {
    this.hint.reset();
    if (result.bonk) {
      this.phase = 'busy';
      this.time.delayedCall(700, () => this.bonk(result));
    } else if (result.healed) this.narrator.say(t('battle.heal'), { force: true });
    this.report({ ...this.snapshot(), last: result });
  }

  bonk(result) {
    this.tweens.add({ targets: this.monster, x: MONSTER.x - 120, scale: 1.15, duration: 160, yoyo: true, ease: 'Quad.easeIn' });
    this.time.delayedCall(160, () => {
      play(this, 'wrong', { volume: 0.45 });
      this.cameras.main.shake(180, 0.006);
      this.drawHearts();
      oops(this, this.hearts.x, this.hearts.y, { shake: false });
      this.updateMonster();
      if (result.lost) return this.finish(false);
      this.narrator.say(t('battle.bonk'), { force: true });
      this.phase = 'play';
      this.drawStrip();
      this.report({ ...this.snapshot(), bonked: this.match.hits });
      return null;
    });
  }

  hintPoint() {
    if (this.phase !== 'play') return null;
    const word = hintWord(this.match);
    if (!word) return null;
    // The next letter of the hint word that isn't picked yet.
    const ids = tilesFor({ tiles: this.match.tiles.filter((tile) => !this.picked.includes(tile.id)) }, word.tiles);
    const i = this.match.tiles.findIndex((tile) => tile.id === ids[0]);
    return i < 0 ? null : { x: tileX(i), y: tileY(i) };
  }

  // ---- the end ----
  finish(won) {
    this.phase = 'done';
    this.drawStrip();
    if (won) {
      this.tweens.add({ targets: this.monster, angle: 360, scale: 0.2, alpha: 0, duration: 900, ease: 'Quad.easeIn' });
      celebrate(this, MONSTER.x, MONSTER.y, { count: 40 });
      play(this, 'star');
      this.narrator.say(t('battle.won'), { force: true });
    } else this.narrator.say(t('battle.lost'), { force: true });
    this.report({ ...this.snapshot(), won });
    this.time.delayedCall(won ? 2600 : 2800, () => this.finishRound(this.skill.id, score(this.match), HEARTS));
  }

  snapshot() {
    const m = this.match;
    return {
      step: this.phase,
      level: this.levelId,
      tiles: m.tiles.map((tile) => ({ id: tile.id, letter: tile.letter, kind: tile.kind })),
      picked: this.pickedTiles().map((tile) => tile.letter),
      monsterHp: m.monsterHp,
      maxHp: m.maxHp,
      hearts: m.hearts,
      countdown: m.countdown,
      used: [...m.used],
      hint: (hintWord(m) || {}).word || null,
      hintTiles: (hintWord(m) || {}).tiles || null,
      done: done(m),
    };
  }
}
