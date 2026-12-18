import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import { IdleHint } from '../ui/HintArrow';
import { glyph } from '../ui/Art';
import { celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, popStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { COLS, GOAL, ROWS, done, getLevel, newGame, step, target, tickSeconds, turn, turnToward } from '../logic/numberSnake';
import { getSkill } from '../curriculum/skills';
import { content } from '../content/index';
import { t } from '../i18n/index';

// Number Snake (ages 5-8): steer the snake to eat the numbers in order (1 to
// 10, or by 2s, 5s or 10s), or ten letters in alphabet order. Tap where it
// should go (above or below it, or to a side), swipe, or use the arrow keys.
// The next one makes it longer and is said; another makes it shorter and
// the one to find is said. A wall or its own tail costs a heart and the
// snake waits in the middle for a tap. The score is the ones eaten without
// a slip before them.
// The snake's clock is real time even under ?fast, so walkthroughs can steer.
//   data: { skillId }
const CELL = 66;
const BOARD = { x: 640 - (CELL * COLS) / 2, y: 222 };
const SWIPE = 40;
const NEXT = { x: 640, y: 168 };
const FOOD_COLOURS = [0xff6fa8, 0xff9a3d, 0x4a6fe3, 0x8e5ce0, 0x2fb36b];

const cellX = (x) => BOARD.x + CELL / 2 + x * CELL;
const cellY = (y) => BOARD.y + CELL / 2 + y * CELL;

export default class NumberSnakeScene extends BaseScene {
  static key = 'NumberSnake';
  static plays = ['NumberSnake'];

  build({ skillId = 'math-snake' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.snakeLevel || 'count';
    this.level = getLevel(this.levelId);
    this.pack = content('dots');
    this.match = newGame(this.level, this.pack.ALPHABET);
    this.phase = 'ready';
    this.clock = 0;
    this.segments = [];
    this.foodSprites = [];
    this.press = null;

    this.addBackdrop(0xdff3d0);
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 30 });
    this.addGameHeader(this.skill);
    this.drawBoard();
    this.nextBadge = this.add.container(NEXT.x, NEXT.y).setDepth(4);
    this.drawSnake(false);
    this.drawFoods();
    this.showNext();

    // A tap turns toward it; a swipe turns that way.
    this.input.on('pointerdown', (pointer) => {
      this.press = { x: pointer.worldX, y: pointer.worldY };
    });
    this.input.on('pointerup', (pointer, over) => {
      if (!this.press || over.some((o) => o !== this.board)) {
        this.press = null;
        return;
      }
      const dx = pointer.worldX - this.press.x;
      const dy = pointer.worldY - this.press.y;
      this.press = null;
      if (Math.hypot(dx, dy) > SWIPE) this.steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      else this.steer(turnToward(this.match, { x: Math.floor((pointer.worldX - BOARD.x) / CELL), y: Math.floor((pointer.worldY - BOARD.y) / CELL) }), true);
    });
    if (this.input.keyboard) {
      ['UP', 'DOWN', 'LEFT', 'RIGHT'].forEach((key) => this.input.keyboard.on(`keydown-${key}`, () => this.steer(key.toLowerCase())));
      this.events.once('shutdown', () => ['UP', 'DOWN', 'LEFT', 'RIGHT'].forEach((key) => this.input.keyboard.off(`keydown-${key}`)));
    }

    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 6000 });
    // One line, so the voice list finds every key (services/voiceLines.js).
    // prettier-ignore
    const intro = this.level.kind === 'letters' ? 'snake.introLetters' : { 2: 'snake.introBy2', 5: 'snake.introBy5', 10: 'snake.introBy10' }[this.match.step] || 'snake.introCount';
    this.narrator.say(t(intro), { show: t('snake.instructions'), force: true });
    this.updateCounter();
    this.report(this.snapshot());
  }

  label(value) {
    return typeof value === 'string' ? value.toUpperCase() : String(value);
  }

  sayLabel(value) {
    const { say } = this.pack;
    speak(this.level.kind === 'letters' ? say.dots.letter({ letter: value }) : say.dots.number({ number: value }));
  }

  // ---- drawing ----
  drawBoard() {
    const w = CELL * COLS;
    const h = CELL * ROWS;
    this.board = this.add.rectangle(BOARD.x + w / 2, BOARD.y + h / 2, w + 16, h + 16, 0x9ccf7e).setRounded(22).setStrokeStyle(6, 0x6fae52);
    this.board.setInteractive();
    this.tag('board', this.board);
    const g = this.add.graphics();
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if ((x + y) % 2) g.fillStyle(0xaedb90, 1).fillRect(BOARD.x + x * CELL, BOARD.y + y * CELL, CELL, CELL);
      }
    }
  }

  // The snake: a big head with eyes, round body pieces getting smaller.
  // `glide` slides each piece to its new cell over one step.
  drawSnake(glide = true) {
    const cells = this.match.snake;
    while (this.segments.length > cells.length) this.segments.pop().destroy();
    while (this.segments.length < cells.length) {
      const i = this.segments.length;
      const from = this.segments[i - 1] || { x: cellX(cells[i].x), y: cellY(cells[i].y) };
      const piece = i === 0 ? this.makeHead() : this.add.circle(0, 0, 25, i % 2 ? 0x3fa34d : 0x4fbf5c).setStrokeStyle(3, 0x2e7d32);
      piece.setPosition(from.x, from.y).setDepth(i === 0 ? 6 : 5);
      this.segments.push(piece);
    }
    cells.forEach((cell, i) => {
      const piece = this.segments[i];
      const x = cellX(cell.x);
      const y = cellY(cell.y);
      if (i > 0) piece.setScale(Math.max(0.62, 1 - i * 0.025));
      if (glide && Math.abs(piece.x - x) + Math.abs(piece.y - y) <= CELL + 1) this.tweens.add({ targets: piece, x, y, duration: tickSeconds(this.match) * 1000 * this.tweens.timeScale });
      else piece.setPosition(x, y);
    });
    const angle = { right: 0, down: 90, left: 180, up: 270 }[this.match.dir];
    this.segments[0].setAngle(angle);
  }

  makeHead() {
    const head = this.add.container(0, 0);
    head.add(this.add.circle(0, 0, 31, 0x4fbf5c).setStrokeStyle(4, 0x2e7d32));
    [-12, 12].forEach((dy) => {
      head.add(this.add.circle(10, dy, 9, 0xffffff));
      head.add(this.add.circle(13, dy, 4.5, COLORS.ink));
    });
    head.add(this.add.rectangle(33, 0, 12, 4, COLORS.red));
    return head;
  }

  drawFoods() {
    this.foodSprites.forEach((s) => s.destroy());
    this.foodSprites = this.match.foods.map((food) => {
      const sprite = this.add.container(cellX(food.x), cellY(food.y)).setDepth(4);
      const colour = FOOD_COLOURS[this.match.pool.indexOf(food.value) % FOOD_COLOURS.length];
      sprite.add(this.add.circle(0, 0, 28, 0xffffff).setStrokeStyle(5, colour));
      const label = this.label(food.value);
      sprite.add(this.add.text(0, 1, label, popStyle(label.length >= 3 ? 22 : 28, colour, { strokeThickness: 0 })).setOrigin(0.5));
      this.tag(`food:${food.value}`, sprite);
      sprite.value = food.value;
      popIn(this, sprite, { duration: 220 });
      return sprite;
    });
  }

  showNext() {
    this.nextBadge.removeAll(true);
    if (this.match.index >= this.match.targets.length) return;
    const label = this.label(target(this.match));
    this.nextBadge.add(this.add.circle(0, 0, 34, COLORS.yellow).setStrokeStyle(5, 0xffffff));
    this.nextBadge.add(this.add.text(0, 1, label, popStyle(label.length >= 3 ? 26 : 32, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5));
    pulse(this, this.nextBadge, { to: 1.2 });
  }

  updateCounter() {
    this.setCounter(Math.min(this.match.index + 1, GOAL), GOAL, this.match.hearts, '❤️');
  }

  // ---- playing ----
  steer(dir, tapped = false) {
    if (this.phase === 'done') return;
    this.hint.reset();
    if (this.phase === 'ready') {
      // The first tap (or a tap after a bump) starts it; turning is optional.
      this.phase = 'play';
      this.clock = 0;
      if (dir) turn(this.match, dir);
      this.report(this.snapshot());
      return;
    }
    if (!dir) return;
    if (turn(this.match, dir) && !tapped) this.report({ turning: dir });
  }

  update(time, delta) {
    if (!this.built || this.phase !== 'play') return;
    this.clock += delta / 1000;
    const tick = tickSeconds(this.match);
    if (this.clock < tick) return;
    this.clock -= tick;
    this.handle(step(this.match));
  }

  handle(event) {
    if (event.type === 'move') {
      this.drawSnake();
      this.report({ head: { ...this.match.snake[0] }, dir: this.match.dir });
      return;
    }
    if (event.type === 'crash') return this.crash();
    // A bite moves the next one: the hint (if showing) starts over from it.
    this.hint.reset();
    const head = this.match.snake[0];
    const hx = cellX(head.x);
    const hy = cellY(head.y);
    this.drawSnake();
    if (event.type === 'wrong') {
      oops(this, hx, hy, { shake: false });
      play(this, 'wrong', { volume: 0.35 });
      this.sayLabel(event.want);
      this.drawFoods();
      pulse(this, this.nextBadge, { to: 1.3 });
      this.report({ ...this.snapshot(), lastBite: { value: event.value, right: false } });
      return;
    }
    celebrate(this, hx, hy, { count: 14 });
    play(this, 'ding', { volume: 0.45, detune: this.match.index * 80 });
    this.sayLabel(event.value);
    this.drawFoods();
    this.showNext();
    this.updateCounter();
    if (event.type === 'won') return this.finish(true);
    this.report({ ...this.snapshot(), lastBite: { value: event.value, right: true } });
    return null;
  }

  crash() {
    const head = this.segments[0];
    oops(this, head.x, head.y);
    play(this, 'wrong', { volume: 0.45 });
    this.cameras.main.shake(180, 0.006);
    this.updateCounter();
    if (done(this.match)) return this.finish(false);
    this.phase = 'ready';
    this.segments.forEach((s) => s.destroy());
    this.segments = [];
    this.drawSnake(false);
    this.drawFoods();
    this.narrator.say(t('snake.bump'), { force: true });
    this.hint.reset();
    this.report({ ...this.snapshot(), crashed: this.match.crashes });
    return null;
  }

  hintPoint() {
    if (this.phase === 'done') return null;
    const food = this.match.foods.find((f) => f.value === target(this.match));
    return food ? { x: cellX(food.x), y: cellY(food.y) } : null;
  }

  // ---- the end ----
  finish(won) {
    this.phase = 'done';
    this.nextBadge.removeAll(true);
    if (won) {
      celebrate(this, 640, 440, { count: 40 });
      const big = glyph(this, 640, 440, '🐍', 140).setDepth(20);
      popIn(this, big);
    } else this.narrator.say(t('snake.over'), { force: true });
    this.report({ ...this.snapshot(), won });
    this.time.delayedCall(won ? 1600 : 2600, () => this.finishRound(this.skill.id, this.match.clean, GOAL));
  }

  snapshot() {
    const m = this.match;
    return {
      step: this.phase,
      level: this.levelId,
      by: m.step,
      targets: m.targets.map((v) => this.label(v)),
      next: m.index < m.targets.length ? m.targets[m.index] : null,
      index: m.index,
      head: { ...m.snake[0] },
      dir: m.dir,
      length: m.snake.length,
      snake: m.snake.map((c) => ({ ...c })),
      foods: m.foods.map((f) => ({ ...f })),
      hearts: m.hearts,
      clean: m.clean,
      wrong: m.wrong,
      crashes: m.crashes,
      cols: COLS,
      rows: ROWS,
    };
  }
}
