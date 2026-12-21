import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import { art } from '../ui/Art';
import { celebrate, oops, pulse } from '../ui/Juice';
import { COLORS, popStyle, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { preloadLines, speak } from '../services/speech';
import { BALL_R, BLOCK, GROUND_Y, MIN_PULL, SHOTS, SLING, aimNumbers, clampPull, current, fortBlocks, guideLength, launch, newRound, next, path, shoot, slotsNow } from '../logic/flingFort';
import { generateQuestion } from '../curriculum/generators';
import { getSkill } from '../curriculum/skills';
import { t } from '../i18n/index';

// Fling Fort (ages 5-10): pull the stone back in the sling, aim and let go
// to knock the block with the answer off the little fort. The fort is four
// towers in a staircase with a number on top of each; the question (3 + 4,
// 6 × 7) is on the sign. The first numbered block the stone touches is the
// answer given. The young ones see the stone's whole path; the 7-8s see its
// start and the angle and power; the 9-10s only the numbers, until two
// misses show the path. 1 point for each question knocked off first time.
// Matter is stepped by hand at 60 Hz in real time (even under ?fast), so the
// path drawn is the path flown.
//   data: { skillId }
const STEP_MS = 1000 / 60;
const STONE = { key: 'rules/rock', emoji: '🪨', size: BALL_R * 2.3 };
const GRAB = 130; // how near the sling a drag can start
const FLY_MS = 4500; // the longest a shot is watched
const PLAIN = 0xc98b4e;
const NUMBERED = 0xffd36b;
const FORK = { left: { x: SLING.x - 34, y: SLING.y - 40 }, right: { x: SLING.x + 30, y: SLING.y - 46 } };

export default class FlingFortScene extends BaseScene {
  static key = 'FlingFort';
  static plays = ['FlingFort'];
  static physics = { default: 'matter', matter: { gravity: { y: 1 }, enableSleeping: true, autoUpdate: false } };

  build({ skillId = 'math-fling-fort' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.flingLevel || 'add';
    const generator = { add: 'add-10', times: 'mult-2-5-10', big: 'mult-12' }[this.levelId];
    this.round = newRound(this.levelId, Array.from({ length: SHOTS }, () => generateQuestion(generator)));
    preloadLines(this.round.shots.flatMap((s) => [s.speech, s.explain]));
    this.phase = 'aim';
    this.pull = null;
    this.blocks = [];
    this.stone = null;
    this.flying = null;
    this.accumulator = 0;
    this.lastResult = null;

    this.addBackdrop(0xd9f0ff, { wash: 0.2 });
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 28 });
    this.addGameHeader(this.skill);

    // The ground: drawn wide, and a Matter floor under the fort and the sling.
    this.add.rectangle(640, GROUND_Y + 300, 3000, 600, 0x8bc34a).setDepth(1);
    this.add.rectangle(640, GROUND_Y + 6, 3000, 12, 0x6fa83a).setDepth(1);
    this.matter.add.rectangle(640, GROUND_Y + 50, 3000, 100, { isStatic: true, friction: 1, label: 'ground' });

    this.sign = this.add.container(1000, 200).setDepth(6);
    this.signBox = this.add.rectangle(0, 0, 300, 86, COLORS.white, 0.95).setRounded(24).setStrokeStyle(5, 0xc98b1e);
    this.signText = this.add.text(0, 2, '', popStyle(44, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5);
    this.sign.add([this.signBox, this.signText]);

    this.drawSling();
    this.guide = this.add.graphics().setDepth(7);
    this.band = this.add.graphics().setDepth(8);
    this.aimText = this.add.text(SLING.x, SLING.y + 150, '', textStyle(30, COLORS.ink)).setOrigin(0.5).setDepth(9);
    this.grab = this.add.circle(SLING.x, SLING.y, GRAB, 0xffffff, 0).setInteractive().setDepth(5);
    this.tag('sling', this.grab);

    this.matter.world.on('collisionstart', (event) => this.collided(event));
    this.input.on('pointerdown', (pointer) => this.startAim(pointer));
    this.input.on('pointermove', (pointer) => this.moveAim(pointer));
    this.input.on('pointerup', () => this.letGo());
    // No 'shutdown' clean-up: Phaser destroys the Matter world (and its
    // listeners) first, and touching it then throws, which breaks ←.

    this.narrator.say(t('fling.intro'), { show: t('fling.instructions'), force: true });
    this.time.delayedCall(2600, () => this.phase === 'aim' && this.askQuestion());
    this.showShot(false);
  }

  // ---- drawing ----
  drawSling() {
    const wood = 0x8a5a2b;
    const g = this.add.graphics().setDepth(4);
    g.lineStyle(16, wood, 1);
    g.lineBetween(SLING.x, GROUND_Y, SLING.x, SLING.y + 20);
    g.lineBetween(SLING.x, SLING.y + 24, FORK.left.x, FORK.left.y);
    g.lineBetween(SLING.x, SLING.y + 24, FORK.right.x, FORK.right.y);
    g.fillStyle(wood, 1).fillCircle(FORK.left.x, FORK.left.y, 9).fillCircle(FORK.right.x, FORK.right.y, 9);
  }

  // A new stone in the sling and a fresh fort for the current question.
  showShot(ask = true) {
    const shot = current(this.round);
    this.blocks.forEach((b) => this.removeBlock(b));
    this.blocks = fortBlocks(slotsNow(shot)).map((spec) => this.makeBlock(spec));
    this.signText.setText(shot.prompt);
    this.signBox.setSize(Math.max(260, this.signText.width + 60), 86);
    pulse(this, this.sign, { to: 1.1 });
    this.newStone();
    this.hitValue = null;
    this.phase = 'aim';
    this.setCounter(this.round.index + 1, SHOTS, this.round.score);
    if (ask) this.askQuestion();
    this.report(this.snapshot());
  }

  askQuestion() {
    const shot = current(this.round);
    this.narrator.say(shot.speech, { show: shot.prompt, force: true });
  }

  makeBlock(spec) {
    const numbered = spec.value !== null;
    const face = this.add.rectangle(spec.x, spec.y, BLOCK, BLOCK, numbered ? NUMBERED : PLAIN).setStrokeStyle(5, numbered ? 0xc98b1e : 0x8a5a2b).setDepth(3);
    this.matter.add.gameObject(face, { shape: { type: 'rectangle', width: BLOCK, height: BLOCK }, friction: 0.9, frictionStatic: 1, restitution: 0, density: 0.002 });
    face.blockValue = spec.value;
    face.tower = spec.tower;
    if (numbered) {
      const text = String(spec.value);
      face.label = this.add.text(spec.x, spec.y, text, popStyle(text.length >= 3 ? 28 : 34, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5).setDepth(3);
      this.tag(`block:${spec.value}`, face);
    }
    return face;
  }

  removeBlock(face) {
    if (face.label) face.label.destroy();
    if (face.body) this.matter.world.remove(face.body);
    face.destroy();
  }

  newStone() {
    if (this.stone) {
      if (this.stone.body) this.matter.world.remove(this.stone.body);
      this.stone.destroy();
    }
    this.stone = art(this, SLING.x, SLING.y - 30, STONE).setDepth(9);
    this.stone.setPosition(SLING.x, SLING.y - 30);
    this.pull = null;
    this.drawBand();
  }

  drawBand() {
    this.band.clear();
    this.guide.clear();
    this.aimText.setText('');
    const at = this.stone ? { x: this.stone.x, y: this.stone.y } : { x: SLING.x, y: SLING.y - 30 };
    this.band.lineStyle(7, 0x5a3a1e, 1);
    this.band.lineBetween(FORK.left.x, FORK.left.y, at.x, at.y);
    this.band.lineBetween(FORK.right.x, FORK.right.y, at.x, at.y);
    if (!this.pull) return;
    // The path dots, as much as this level (or a help) shows.
    const points = path(this.pull);
    const show = Math.floor(points.length * guideLength(this.round));
    this.guide.fillStyle(COLORS.white, 0.95);
    for (let i = 3; i < show; i += 3) this.guide.fillCircle(points[i].x, points[i].y, 6 - Math.min(3, i / 40));
    if (this.round.level.numbers) {
      const { angle, power } = aimNumbers(this.pull);
      this.aimText.setText(t('fling.aim', { angle, power }));
    }
  }

  // ---- aiming ----
  startAim(pointer) {
    if (this.phase !== 'aim') return;
    if (Math.hypot(pointer.worldX - SLING.x, pointer.worldY - SLING.y) > GRAB) return;
    this.phase = 'pulling';
    this.moveAim(pointer);
  }

  moveAim(pointer) {
    if (this.phase !== 'pulling') return;
    const p = clampPull(pointer.worldX - SLING.x, pointer.worldY - SLING.y);
    // Only back and down from the sling: the stone flies forward.
    this.pull = { dx: Math.min(0, p.dx), dy: Math.max(-40, p.dy) };
    this.stone.setPosition(SLING.x + this.pull.dx, SLING.y + this.pull.dy);
    this.drawBand();
    this.report({ pull: { ...this.pull }, aim: aimNumbers(this.pull) });
  }

  letGo() {
    if (this.phase !== 'pulling') return;
    const pull = this.pull;
    if (!pull || Math.hypot(pull.dx, pull.dy) < MIN_PULL) {
      this.phase = 'aim';
      this.newStone();
      return;
    }
    this.phase = 'fly';
    this.guide.clear();
    const v = launch(pull);
    const start = { x: SLING.x + clampPull(pull.dx, pull.dy).dx, y: SLING.y + clampPull(pull.dx, pull.dy).dy };
    this.stone.setPosition(start.x, start.y);
    this.matter.add.gameObject(this.stone, { shape: { type: 'circle', radius: BALL_R }, frictionAir: 0, friction: 0.4, restitution: 0.25, density: 0.01, label: 'stone' });
    this.stone.setVelocity(v.vx, v.vy);
    this.flying = { start: this.time.now, realMs: 0, far: start.x, stillMs: 0, afterHitMs: 0 };
    this.band.clear();
    this.band.lineStyle(7, 0x5a3a1e, 1);
    this.band.lineBetween(FORK.left.x, FORK.left.y, SLING.x, SLING.y - 30);
    this.band.lineBetween(FORK.right.x, FORK.right.y, SLING.x, SLING.y - 30);
    play(this, 'kitchen-tap', { volume: 0.4, detune: -600 });
    this.report(this.snapshot());
  }

  collided(event) {
    if (this.phase !== 'fly' || this.hitValue !== null) return;
    event.pairs.forEach(({ bodyA, bodyB }) => {
      if (this.hitValue !== null) return;
      const stone = this.stone && this.stone.body;
      const other = bodyA === stone ? bodyB : bodyB === stone ? bodyA : null;
      const face = other && other.gameObject;
      if (face && face.blockValue !== null && face.blockValue !== undefined) {
        this.hitValue = face.blockValue;
        this.hitBlock = face;
      } else if (face && face.blockValue === null) play(this, 'kitchen-tap', { volume: 0.25, detune: -900 });
    });
  }

  // ---- the world ----
  update(time, delta) {
    if (!this.built) return;
    const ms = Math.min(delta, 100);
    this.accumulator += ms;
    let steps = 0;
    while (this.accumulator >= STEP_MS && steps < 6) {
      this.matter.world.step(STEP_MS);
      this.accumulator -= STEP_MS;
      steps += 1;
    }
    if (steps === 6) this.accumulator = 0;
    this.blocks.forEach((face) => face.label && face.label.setPosition(face.x, face.y).setRotation(face.rotation));
    if (this.phase === 'fly') this.watchShot(ms);
  }

  watchShot(ms) {
    const f = this.flying;
    const s = this.stone;
    f.realMs += ms;
    f.far = Math.max(f.far, s.x);
    const speed = s.body ? Math.hypot(s.body.velocity.x, s.body.velocity.y) : 0;
    f.stillMs = speed < 0.4 ? f.stillMs + ms : 0;
    if (this.hitValue !== null) f.afterHitMs += ms;
    const gone = s.x > 1500 || s.y > 900 || s.x < -200;
    if (f.afterHitMs > 250 || gone || f.stillMs > 400 || f.realMs > FLY_MS) this.judge();
  }

  judge() {
    this.phase = 'judged';
    const shot = current(this.round);
    const outcome = shoot(this.round, this.hitValue, this.flying.far);
    this.lastResult = outcome.result;
    if (outcome.result === 'right') {
      const block = this.hitBlock;
      play(this, 'correct', { volume: 0.5 });
      celebrate(this, block.x, block.y, { count: 26 });
      this.juiceAt = this.time.now;
      if (block.label) block.label.setVisible(false);
      this.tweens.add({ targets: block, scale: 1.5, alpha: 0, duration: 260, onComplete: () => block.setVisible(false) });
      if (block.body) this.matter.world.remove(block.body);
      speak(shot.explain || String(shot.answer));
      this.setCounter(this.round.index + 1, SHOTS, this.round.score);
      this.report(this.snapshot());
      this.time.delayedCall(2200, () => {
        if (next(this.round)) this.showShot();
        else this.finish();
      });
      return;
    }
    if (outcome.result === 'wrong') {
      const block = this.hitBlock;
      play(this, 'wrong', { volume: 0.45 });
      oops(this, block.x, block.y - 50, { shake: false });
      block.setFillStyle(0xff8a80);
      this.narrator.say(t('fling.say.wrong'), { force: true });
    } else {
      play(this, 'kitchen-tap', { volume: 0.3, detune: -1200 });
      // One line, so the voice list finds every key (services/voiceLines.js).
      // prettier-ignore
      const line = outcome.result === 'short' ? 'fling.say.short' : 'fling.say.long';
      this.narrator.say(t(line), { force: true });
    }
    if (guideLength(this.round) === 1 && this.round.level.guide < 1 && shot.misses + shot.tries === 2) this.time.delayedCall(1500, () => this.narrator.say(t('fling.say.help'), { force: true }));
    this.report(this.snapshot());
    this.time.delayedCall(1900, () => this.showShot(false));
  }

  finish() {
    this.phase = 'done';
    celebrate(this, 640, 360, { count: 40 });
    this.report(this.snapshot());
    this.time.delayedCall(1200, () => this.finishRound(this.skill.id, this.round.score, SHOTS));
  }

  snapshot() {
    const shot = current(this.round);
    return {
      step: this.phase,
      level: this.levelId,
      index: this.round.index,
      prompt: shot.prompt,
      answer: shot.answer,
      slots: slotsNow(shot),
      tries: shot.tries,
      misses: shot.misses,
      guide: guideLength(this.round),
      numbers: this.round.level.numbers,
      result: this.lastResult,
      score: this.round.score,
      total: SHOTS,
    };
  }
}
