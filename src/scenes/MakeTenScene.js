import Phaser from 'phaser';
import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import { IdleHint } from '../ui/HintArrow';
import { blockColour } from '../ui/NumberBlock';
import { celebrate, popIn } from '../ui/Juice';
import { COLORS, popStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { COLUMNS, ROWS, allPairs, canDrop, drop, getLevel, isFull, newJar, nextNumber, popColumns } from '../logic/makeTen';
import { getSkill } from '../curriculum/skills';
import { t } from '../i18n/index';

// Make 10 (ages 5-8): a number waits above a glass jar of 5 columns. Tap a
// column and it drops in. Two numbers that touch and make 10 together (or
// 20, or 100) pop, and whatever was above them falls, which can pop more.
// The round ends when `goal` pairs have popped or the drops run out; each
// pair popped is a point. After a while without
// a tap, an arrow shows a column where the number would pop.
//   data: { skillId }
const CELL = 92;
const JAR = { x: 640, bottom: 688 };
const JAR_WIDTH = CELL * COLUMNS;
const JAR_LEFT = JAR.x - JAR_WIDTH / 2;
const JAR_TOP = JAR.bottom - CELL * ROWS;
const WAIT_Y = JAR_TOP - 62;
const BALL = 40;
const FALL_MS = 260;
const POP_MS = 520;
const SAY_MS = 1500;

const columnX = (column) => JAR_LEFT + CELL / 2 + column * CELL;
const rowY = (row) => JAR.bottom - CELL / 2 - row * CELL;

export default class MakeTenScene extends BaseScene {
  static key = 'MakeTen';
  static plays = ['MakeTen'];

  // The level's "3 and 7 make 10!" lines, loaded before it opens.
  static prepare({ skillId = 'math-make-10' } = {}) {
    const level = getLevel(getSkill(skillId).tenLevel);
    return allPairs(level).map(({ a, b }) => t('makeTen.sayMerge', { a, b, total: level.target }));
  }

  build({ skillId = 'math-make-10' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.tenLevel || 'ten';
    this.level = getLevel(this.levelId);
    this.jar = newJar(this.level);
    this.made = 0;
    this.dropsLeft = this.level.drops;
    this.busy = false;
    this.column = 2;
    this.waiting = null;

    this.bg = this.addBackdrop(0xfff1e0, { wash: 0.35 });
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 30 });
    this.addGameHeader(this.skill);
    this.drawJar();
    // The balls on screen, laid out like the jar: balls[column][row].
    this.balls = this.jar.map((column, c) => column.map((value, r) => this.makeBall(value, columnX(c), rowY(r))));

    // A tall tap area over each column, from above the jar to its bottom.
    this.hits = Array.from({ length: COLUMNS }, (_, c) => {
      const hit = this.add.rectangle(columnX(c), (WAIT_Y - BALL + JAR.bottom) / 2, CELL, JAR.bottom - WAIT_Y + BALL, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => this.aim(c));
      hit.on('pointerup', () => this.dropInto(c));
      this.tag(`column:${c}`, hit);
      return hit;
    });

    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 7000 });
    const intro = this.levelId === 'twenty' ? 'makeTen.introTwenty' : this.levelId === 'hundred' ? 'makeTen.introHundred' : 'makeTen.introTen';
    this.narrator.say(t(intro), { show: t('makeTen.instructions'), force: true });
    this.newNumber();
  }

  // The glass jar: a pale glass body, its columns marked faintly, a lid.
  drawJar() {
    const glass = this.add.rectangle(JAR.x, JAR.bottom - (CELL * ROWS) / 2 + 6, JAR_WIDTH + 28, CELL * ROWS + 24, 0xe6f4ff, 0.75).setRounded(36);
    glass.setStrokeStyle(6, 0xffffff, 0.95);
    for (let c = 1; c < COLUMNS; c++) {
      this.add.rectangle(JAR_LEFT + c * CELL, JAR.bottom - (CELL * ROWS) / 2, 3, CELL * ROWS - 16, 0xb9d9ef, 0.6);
    }
    this.add.rectangle(JAR.x - JAR_WIDTH / 2 + 30, JAR.bottom - CELL * ROWS / 2, 14, CELL * ROWS - 60, 0xffffff, 0.45).setRounded(7);
  }

  // A ball with its number, coloured by where the number is in the level.
  makeBall(value, x, y) {
    const index = this.level.numbers.indexOf(value);
    const fill = blockColour((index % 10) + 1);
    const edge = Phaser.Display.Color.IntegerToColor(fill).darken(22).color;
    const ball = this.add.container(x, y);
    ball.add(this.add.circle(0, 0, BALL, fill).setStrokeStyle(4, edge));
    ball.add(this.add.circle(-13, -14, 10, 0xffffff, 0.45));
    ball.add(this.add.text(0, 2, String(value), popStyle(value >= 10 ? 30 : 36, COLORS.white)).setOrigin(0.5));
    ball.value = value;
    return ball;
  }

  // ---- the number waiting to drop ----
  newNumber() {
    if (this.made >= this.level.goal || this.dropsLeft <= 0 || isFull(this.jar)) return this.finish();
    this.next = nextNumber(this.jar, this.level);
    if (!canDrop(this.jar, this.column)) this.column = this.jar.findIndex((col, c) => canDrop(this.jar, c));
    this.waiting = this.makeBall(this.next, columnX(this.column), WAIT_Y).setDepth(5);
    popIn(this, this.waiting);
    this.busy = false;
    this.hint.reset();
    this.updateCounter();
    this.report(this.snapshot('play'));
  }

  updateCounter() {
    this.setCounter(this.made, this.level.goal, this.dropsLeft, '🔵');
  }

  aim(column) {
    if (this.busy || !this.waiting || !canDrop(this.jar, column)) return;
    this.column = column;
    this.tweens.add({ targets: this.waiting, x: columnX(column), duration: 90 });
  }

  hintPoint() {
    if (this.busy || !this.waiting) return null;
    const columns = popColumns(this.jar, this.next, this.level.target);
    if (!columns.length) return null;
    const column = columns[0];
    return { x: columnX(column), y: rowY(this.jar[column].length) };
  }

  // ---- dropping ----
  dropInto(column) {
    if (this.busy || !this.waiting) return;
    const result = drop(this.jar, column, this.next, this.level.target);
    if (!result) {
      play(this, 'wrong', { volume: 0.4 });
      this.tweens.add({ targets: this.waiting, x: this.waiting.x + 10, yoyo: true, repeat: 2, duration: 50 });
      return;
    }
    this.busy = true;
    this.hint.reset();
    this.column = column;
    this.dropsLeft -= 1;
    const ball = this.waiting;
    this.waiting = null;
    ball.setDepth(1);
    this.balls[column].push(ball);
    const { row } = result.landed;
    this.tweens.add({
      targets: ball,
      x: columnX(column),
      y: rowY(row),
      duration: FALL_MS + (ROWS - row) * 40,
      ease: 'Bounce.easeOut',
      onComplete: () => {
        play(this, 'ding', { volume: 0.35, detune: (ball.value % 10) * 60 });
        this.jar = result.jar;
        this.popAll(result.pops, () => this.newNumber());
      },
    });
    this.updateCounter();
    this.report({ step: 'dropping', dropped: { column, value: ball.value } });
  }

  // The pairs pop one after another: the two balls meet and burst, the sum
  // shows and is said, then everything above falls.
  popAll(pops, done) {
    if (!pops.length) return done();
    const [pop, ...rest] = pops;
    const a = this.balls[pop.a.column][pop.a.row];
    const b = this.balls[pop.b.column][pop.b.row];
    // Out of the layout (the higher one first, so the other's row stays).
    [pop.a, pop.b]
      .slice()
      .sort((x, y) => (x.column === y.column ? y.row - x.row : 0))
      .forEach(({ column, row }) => this.balls[column].splice(row, 1));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    a.setDepth(6);
    b.setDepth(6);
    this.tweens.add({ targets: [a, b], x: mid.x, y: mid.y, scale: 1.25, duration: POP_MS * 0.45, ease: 'Quad.easeIn' });
    this.time.delayedCall(POP_MS * 0.45, () => {
      a.destroy();
      b.destroy();
      play(this, 'correct');
      celebrate(this, mid.x, mid.y);
      this.made += 1;
      const sum = this.add.text(mid.x, mid.y, `${pop.a.value} + ${pop.b.value} = ${this.level.target}`, popStyle(40, COLORS.ink)).setOrigin(0.5).setDepth(8);
      popIn(this, sum);
      this.tweens.add({ targets: sum, y: mid.y - 70, alpha: 0, delay: 700, duration: 600, onComplete: () => sum.destroy() });
      speak(t('makeTen.sayMerge', { a: pop.a.value, b: pop.b.value, total: this.level.target }));
      this.updateCounter();
      this.report({ step: 'popped', made: this.made });
      this.settle();
      this.time.delayedCall(rest.length ? SAY_MS : POP_MS, () => this.popAll(rest, done));
    });
  }

  // Every ball slides to its place in the layout (those above a pop fall).
  settle() {
    this.balls.forEach((column, c) =>
      column.forEach((ball, r) => {
        if (ball.y !== rowY(r)) this.tweens.add({ targets: ball, x: columnX(c), y: rowY(r), duration: FALL_MS, ease: 'Bounce.easeOut' });
      })
    );
  }

  // ---- the end ----
  finish() {
    this.busy = true;
    this.report(this.snapshot('done'));
    this.time.delayedCall(1200, () => this.finishRound(this.skill.id, Math.min(this.made, this.level.goal), this.level.goal));
  }

  snapshot(step) {
    return {
      step,
      level: this.levelId,
      target: this.level.target,
      jar: this.jar.map((column) => [...column]),
      next: step === 'play' ? this.next : null,
      popColumns: step === 'play' ? popColumns(this.jar, this.next, this.level.target) : [],
      made: this.made,
      goal: this.level.goal,
      dropsLeft: this.dropsLeft,
    };
  }
}
