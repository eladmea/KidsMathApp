import BaseScene from '../ui/BaseScene';
import Button from '../ui/Button';
import Narrator from '../ui/Narrator';
import { IdleHint } from '../ui/HintArrow';
import { glyph } from '../ui/Art';
import { celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, popStyle } from '../ui/theme';
import { play } from '../services/audio';
import { DIRS, PUZZLES, TOTAL, cellOf, getLevel, groupState, indexOf, move, newPuzzle, newRound, nextTap, points, restart, solve, stuck, undo, walkTo } from '../logic/cratePush';
import { getSkill } from '../curriculum/skills';
import { t } from '../i18n/index';

// Crate Push (ages 7-10): push numbered crates onto coloured marks so the
// crates on each colour add up (or, for 9-10, multiply) to its number. Tap
// a floor cell to walk there, tap a crate next to you to push it, or swipe
// or use the arrow keys. ↩️ takes a push back, 🔄 starts the puzzle again.
// A crate stuck where it can't help any more is pointed out. Three puzzles;
// each is worth 2 points, 1 after a wrong sum.
//   data: { skillId }
const AREA = { x: 450, y: 445, width: 800, height: 520 };
const PANEL = { x: 1050, y: 250, row: 120 };
const SLOT = 64;
const STEP_MS = 120;
const GROUP_COLOURS = { a: 0xff8a1f, b: 0x3d6fe8, c: 0x2fb36b };
const OPS = { '+': '+', x: '×' };

export default class CratePushScene extends BaseScene {
  static key = 'CratePush';
  static plays = ['CratePush'];

  build({ skillId = 'logic-crates' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.crateLevel || 'builders';
    this.level = getLevel(this.levelId);
    this.round = newRound(this.level);
    this.index = 0;
    this.score = 0;
    this.phase = 'play';
    this.walking = [];
    this.walkTimer = null;
    this.planTimer = null;
    this.press = null;
    this.boardObjects = [];
    this.crateSprites = [];
    this.rows = [];

    this.addBackdrop(0xe4ecff);
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 28 });
    this.addGameHeader(this.skill);

    this.undoButton = new Button(this, PANEL.x - 75, 600, { label: '↩️', width: 120, height: 96, fontSize: 40, color: COLORS.primary, onTap: () => this.takeBack() }).setDepth(10);
    this.restartButton = new Button(this, PANEL.x + 75, 600, { label: '🔄', width: 120, height: 96, fontSize: 40, color: COLORS.gray, onTap: () => this.startAgain() }).setDepth(10);
    this.tag('undo', this.undoButton.box);
    this.tag('restart', this.restartButton.box);

    // A tap walks there (or pushes the crate next to you); a swipe steps.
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
      if (Math.hypot(dx, dy) > 40) this.stepOnce(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      else this.tapCell(Math.floor((pointer.worldX - this.origin.x) / this.cell), Math.floor((pointer.worldY - this.origin.y) / this.cell));
    });
    if (this.input.keyboard) {
      const keys = { UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right' };
      Object.entries(keys).forEach(([key, dir]) => this.input.keyboard.on(`keydown-${key}`, () => this.stepOnce(dir)));
      this.events.once('shutdown', () => Object.keys(keys).forEach((key) => this.input.keyboard.off(`keydown-${key}`)));
    }

    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 9000 });
    // One line, so the voice list finds every key (services/voiceLines.js).
    const intro = this.levelId === 'masters' ? 'crates.introMasters' : 'crates.introBuilders';
    this.narrator.say(t(intro), { show: t('crates.instructions'), force: true });
    this.startPuzzle();
  }

  // ---- drawing ----
  startPuzzle() {
    this.puzzle = newPuzzle(this.round[this.index], this.level);
    this.start = { player: this.puzzle.player, crates: [...this.puzzle.crates] };
    this.plan = solve(this.puzzle);
    this.isStuck = false;
    this.phase = 'play';
    this.boardObjects.forEach((o) => o.destroy());
    this.boardObjects = [];
    this.drawBoard();
    this.drawPanel();
    this.updateButtons();
    this.setCounter(this.index + 1, PUZZLES, this.score);
    this.report(this.snapshot());
  }

  keep(object) {
    this.boardObjects.push(object);
    return object;
  }

  cellX(i) {
    return this.origin.x + this.cell / 2 + (i % this.puzzle.width) * this.cell;
  }

  cellY(i) {
    return this.origin.y + this.cell / 2 + Math.floor(i / this.puzzle.width) * this.cell;
  }

  drawBoard() {
    const p = this.puzzle;
    this.cell = Math.min(84, Math.floor(AREA.width / p.width), Math.floor(AREA.height / p.height));
    const size = this.cell;
    this.origin = { x: AREA.x - (p.width * size) / 2, y: AREA.y - (p.height * size) / 2 };
    this.board = this.keep(this.add.rectangle(AREA.x, AREA.y, p.width * size, p.height * size, 0x000000, 0.001).setInteractive());
    this.tag('board', this.board);
    const marks = new Map(p.groups.flatMap((g) => g.marks.map((m) => [m, g.id])));
    for (let i = 0; i < p.floor.length; i++) {
      const x = this.cellX(i);
      const y = this.cellY(i);
      const { x: cx, y: cy } = cellOf(p, i);
      if (!p.floor[i]) {
        this.keep(this.add.rectangle(x, y, size - 4, size - 4, 0x9c7a5b).setRounded(10).setStrokeStyle(3, 0x7a5a3f));
        continue;
      }
      const tile = this.keep(this.add.rectangle(x, y, size, size, (cx + cy) % 2 ? 0xfff3dc : 0xf6e5c3));
      this.tag(`cell:${cx}:${cy}`, tile);
      if (marks.has(i)) {
        const colour = GROUP_COLOURS[marks.get(i)];
        this.keep(this.add.rectangle(x, y, size - 14, size - 14, colour, 0.22).setRounded(12).setStrokeStyle(5, colour));
        this.keep(this.add.circle(x, y, size * 0.1, colour, 0.7));
      }
    }
    this.crateSprites = p.crates.map((at, c) => {
      const crate = this.keep(this.add.container(this.cellX(at), this.cellY(at)).setDepth(5));
      crate.box = this.add.rectangle(0, 0, size - 12, size - 12, 0xdca46a).setRounded(10).setStrokeStyle(5, 0x8d5524);
      crate.add(crate.box);
      crate.add(this.add.rectangle(0, 0, size - 30, size - 30, 0x000000, 0).setStrokeStyle(2, 0xa86b35, 0.6));
      crate.add(this.add.text(0, 2, String(p.values[c]), popStyle(Math.round(size * 0.46), COLORS.white, { stroke: '#6b3d14', strokeThickness: 6 })).setOrigin(0.5));
      this.tag(`crate:${c}`, crate.box);
      return crate;
    });
    this.player = this.keep(glyph(this, this.cellX(p.player), this.cellY(p.player), '🐻', Math.round(size * 0.74)).setDepth(6));
    this.tag('player', this.player);
    popIn(this, this.crateSprites, { stagger: 50, duration: 260 });
  }

  // Each group as a sum: [3] + [?] = 7, in the group's colour.
  drawPanel() {
    this.rows = this.puzzle.groups.map((group, g) => {
      const n = group.marks.length;
      const width = n * SLOT + (n - 1) * 40 + 50 + 84;
      let x = PANEL.x - width / 2;
      const y = PANEL.y + g * PANEL.row - ((this.puzzle.groups.length - 1) * PANEL.row) / 2 + 40;
      const colour = GROUP_COLOURS[group.id];
      const slots = [];
      for (let k = 0; k < n; k++) {
        this.keep(this.add.rectangle(x + SLOT / 2, y, SLOT, SLOT, 0xffffff).setRounded(14).setStrokeStyle(5, colour));
        slots.push(this.keep(this.add.text(x + SLOT / 2, y + 2, '?', popStyle(34, colour, { strokeThickness: 0 })).setOrigin(0.5)));
        x += SLOT;
        if (k < n - 1) {
          this.keep(this.add.text(x + 20, y, OPS[group.op], popStyle(36, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5));
          x += 40;
        }
      }
      this.keep(this.add.text(x + 25, y, '=', popStyle(36, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5));
      const target = this.keep(this.add.circle(x + 50 + 42, y, 40, colour).setStrokeStyle(5, 0xffffff));
      this.keep(this.add.text(x + 92, y + 2, String(group.target), popStyle(34, COLORS.white)).setOrigin(0.5));
      const mark = this.keep(glyph(this, x + 92 + 38, y - 34, '✅', 34).setVisible(false));
      return { slots, target, mark, y, right: false };
    });
    this.updatePanel();
  }

  updatePanel() {
    this.puzzle.groups.forEach((group, g) => {
      const state = groupState(this.puzzle, group);
      const row = this.rows[g];
      state.on.forEach((value, k) => row.slots[k].setText(value === null ? '?' : String(value)));
      row.target.setFillStyle(state.full && !state.right ? COLORS.red : GROUP_COLOURS[group.id]);
      row.mark.setVisible(state.right);
      this.crateSprites.forEach((sprite, c) => {
        if (group.marks.includes(this.puzzle.crates[c])) sprite.box.setStrokeStyle(5, state.right ? COLORS.green : GROUP_COLOURS[group.id]);
      });
      row.right = state.right;
    });
    const marks = new Set(this.puzzle.groups.flatMap((g) => g.marks));
    this.crateSprites.forEach((sprite, c) => {
      if (!marks.has(this.puzzle.crates[c])) sprite.box.setStrokeStyle(5, 0x8d5524);
    });
  }

  updateButtons() {
    this.undoButton.setAlpha(this.puzzle.history.length ? 1 : 0.5);
  }

  // ---- moving ----
  tapCell(x, y) {
    if (this.phase !== 'play') return;
    const p = this.puzzle;
    if (x < 0 || y < 0 || x >= p.width || y >= p.height) return;
    const cell = indexOf(p, { x, y });
    const here = cellOf(p, p.player);
    const crate = p.crates.indexOf(cell);
    if (crate >= 0) {
      // A crate next to you: push it away from you.
      const dir = Object.keys(DIRS).find((d) => DIRS[d].x === x - here.x && DIRS[d].y === y - here.y);
      if (dir) this.stepOnce(dir);
      return;
    }
    if (!p.floor[cell]) return;
    const path = walkTo(p, cell);
    if (!path || !path.length) return;
    this.stopWalking();
    this.walking = path;
    this.walkOn();
  }

  walkOn() {
    if (!this.walking.length || this.phase !== 'play') return;
    this.step(this.walking.shift());
    if (this.walking.length) this.walkTimer = this.time.delayedCall(STEP_MS, () => this.walkOn());
  }

  stopWalking() {
    this.walking = [];
    if (this.walkTimer) this.walkTimer.remove();
    this.walkTimer = null;
  }

  stepOnce(dir) {
    if (this.phase !== 'play') return;
    this.stopWalking();
    this.step(dir);
  }

  step(dir) {
    const p = this.puzzle;
    this.hint.reset();
    const event = move(p, dir);
    if (event.type === 'blocked') {
      this.stopWalking();
      return;
    }
    this.slide(this.player, p.player);
    if (event.type === 'walk') {
      this.report(this.snapshot());
      return;
    }
    this.slide(this.crateSprites[event.crate], event.to);
    play(this, 'kitchen-clink', { volume: 0.25, detune: -300 });
    // Following the plan keeps it; anything else plans again.
    if (this.plan && this.plan[0] && this.plan[0].crate === event.crate && this.plan[0].dir === dir) this.plan.shift();
    else this.replan();
    this.updatePanel();
    this.updateButtons();
    const x = this.cellX(event.to);
    const y = this.cellY(event.to);
    if (event.type === 'wrong') {
      oops(this, x, y, { shake: false });
      play(this, 'wrong', { volume: 0.4 });
      this.narrator.say(t('crates.wrong'), { force: true });
      pulse(this, this.undoButton, { to: 1.2 });
    } else if (event.type === 'group') {
      play(this, 'ding', { volume: 0.5 });
      celebrate(this, x, y, { count: 12 });
    } else if (event.type === 'solved') {
      return this.solvedPuzzle(x, y);
    }
    const wasStuck = this.isStuck;
    this.isStuck = event.type !== 'wrong' && stuck(p);
    if (this.isStuck && !wasStuck) {
      this.narrator.say(t('crates.stuck'), { force: true });
      pulse(this, this.undoButton, { to: 1.25 });
    }
    this.report(this.snapshot());
    return null;
  }

  slide(sprite, cell) {
    this.tweens.add({ targets: sprite, x: this.cellX(cell), y: this.cellY(cell), duration: STEP_MS * 0.9 });
  }

  // Plans again a moment after the crates settle (it can take a little while).
  replan() {
    this.plan = null;
    if (this.planTimer) this.planTimer.remove();
    this.planTimer = this.time.delayedCall(STEP_MS * 2, () => {
      if (this.phase !== 'play') return;
      this.plan = solve(this.puzzle);
      this.report(this.snapshot());
    });
  }

  placeAll() {
    const p = this.puzzle;
    this.slide(this.player, p.player);
    this.crateSprites.forEach((sprite, c) => this.slide(sprite, p.crates[c]));
    this.updatePanel();
    this.updateButtons();
    this.isStuck = false;
    this.replan();
    this.report(this.snapshot());
  }

  takeBack() {
    if (this.phase !== 'play') return;
    this.stopWalking();
    this.hint.reset();
    if (undo(this.puzzle)) this.placeAll();
  }

  startAgain() {
    if (this.phase !== 'play') return;
    this.stopWalking();
    this.hint.reset();
    restart(this.puzzle, this.start);
    this.placeAll();
  }

  hintPoint() {
    if (this.phase !== 'play') return null;
    const tap = nextTap(this.puzzle, this.plan);
    return tap ? { x: this.cellX(tap.cell), y: this.cellY(tap.cell) } : null;
  }

  // ---- the end ----
  solvedPuzzle(x, y) {
    this.phase = 'between';
    this.stopWalking();
    this.score += points(this.puzzle);
    this.setCounter(this.index + 1, PUZZLES, this.score);
    celebrate(this, AREA.x, AREA.y, { count: 36 });
    play(this, 'cheer', { volume: 0.5 });
    this.narrator.say(t('crates.solved'), { force: true });
    pulse(this, this.player, { to: 1.3 });
    this.report({ ...this.snapshot(), solvedAt: { x, y } });
    this.time.delayedCall(1800, () => {
      this.index += 1;
      if (this.index < PUZZLES) this.startPuzzle();
      else this.finish();
    });
    return null;
  }

  finish() {
    this.phase = 'done';
    this.report(this.snapshot());
    this.finishRound(this.skill.id, this.score, TOTAL);
  }

  snapshot() {
    const p = this.puzzle;
    const tap = this.phase === 'play' ? nextTap(p, this.plan) : null;
    return {
      step: this.phase,
      level: this.levelId,
      puzzle: this.index,
      puzzles: PUZZLES,
      score: this.score,
      width: p.width,
      height: p.height,
      player: cellOf(p, p.player),
      crates: p.crates.map((at, c) => ({ ...cellOf(p, at), value: p.values[c] })),
      groups: p.groups.map((g) => groupState(p, g)),
      pushes: p.moves,
      undo: p.history.length,
      wrong: p.wrong,
      stuck: this.isStuck,
      tap: tap ? { ...cellOf(p, tap.cell), push: Boolean(tap.dir) } : null,
    };
  }
}
