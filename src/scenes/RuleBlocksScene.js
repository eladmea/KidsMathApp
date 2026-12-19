import BaseScene from '../ui/BaseScene';
import Button from '../ui/Button';
import Narrator from '../ui/Narrator';
import { IdleHint } from '../ui/HintArrow';
import { art, glyph } from '../ui/Art';
import { celebrate, popIn, pulse } from '../ui/Juice';
import { COLORS, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { DIRS, PUZZLES, TOTAL, cellOf, indexOf, knownPlan, move, newPuzzle, newRound, nextTap, points, qualities, readRules, restart, solve, startPlan, undo, walkTo } from '../logic/ruleBlocks';
import { getSkill } from '../curriculum/skills';
import { isRtl, t } from '../i18n/index';

// Rule Blocks (ages 9-10): help the bear to the honey on a grid where some
// rules are picture blocks. Push them into sentences (rock = feather is
// ROCK IS LIGHT, pond ⊘ wall is POND IS NOT SOLID) and things change what
// they do; the voice reads each new sentence. Tap a cell to walk there, tap a block next to the bear to push
// it, or swipe or use the arrow keys. ↩️ takes a push back, 🔄 starts the
// puzzle again. Three puzzles, each worth 2 points (1 if the hint had to
// show the way). The outer wall of a map is drawn as a frame, not as cells.
//   data: { skillId }
const AREA = { x: 470, y: 452, width: 860, height: 500 };
const PANEL = { x: 1100, y: 238, row: 46 };
const STEP_MS = 120;
// Each block is a picture (src/assets/images/rules/), with the emoji as a
// fallback. IS and NOT are drawn as signs: = and a crossed circle.
const PICTURES = { rock: '🪨', tree: '🌳', pond: '🌊', honey: '🍯', solid: '🧱', light: '🪶', goal: '⭐' };
const PANEL_TILE = 54;
const WORD_COLOURS = { rock: 0x4a6fe3, tree: 0x4a6fe3, pond: 0x4a6fe3, honey: 0x4a6fe3, is: 0x2d3142, not: 0xe53935, solid: 0x8d6e63, light: 0xf29b0f, goal: 0x2e9e47 };
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const sayKey = (rule) => `rules.say.${rule.noun}${rule.not ? 'Not' : ''}${capital(rule.quality)}`;
const sentence = (rule) => `${rule.noun} ${rule.not ? 'is not' : 'is'} ${rule.quality}`;

export default class RuleBlocksScene extends BaseScene {
  static key = 'RuleBlocks';
  static plays = ['RuleBlocks'];

  build({ skillId = 'logic-rule-blocks' } = {}) {
    this.skill = getSkill(skillId);
    this.round = newRound();
    this.index = 0;
    this.score = 0;
    this.phase = 'play';
    this.walking = [];
    this.walkTimer = null;
    this.planTimer = null;
    this.press = null;
    this.boardObjects = [];
    this.blockSprites = [];
    this.panelLines = [];
    this.lost = false;

    this.addBackdrop(0xe6f3e0);
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 28 });
    this.addGameHeader(this.skill);

    this.add.rectangle(PANEL.x, 400, 300, 380, 0xffffff, 0.75).setRounded(24).setStrokeStyle(3, 0xc8dcc0);
    this.add.text(PANEL.x, PANEL.y, t('rules.now'), textStyle(28, COLORS.ink)).setOrigin(0.5);
    this.undoButton = new Button(this, PANEL.x - 72, 640, { label: '↩️', width: 120, height: 96, fontSize: 40, color: COLORS.primary, onTap: () => this.takeBack() }).setDepth(10);
    this.restartButton = new Button(this, PANEL.x + 72, 640, { label: '🔄', width: 120, height: 96, fontSize: 40, color: COLORS.gray, onTap: () => this.startAgain() }).setDepth(10);
    this.tag('undo', this.undoButton.box);
    this.tag('restart', this.restartButton.box);

    // A tap walks there (or pushes the block next to the bear); a swipe steps.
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
      else this.tapCell(Math.floor((pointer.worldX - this.origin.x) / this.cell) + 1, Math.floor((pointer.worldY - this.origin.y) / this.cell) + 1);
    });
    if (this.input.keyboard) {
      const keys = { UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right' };
      Object.entries(keys).forEach(([key, dir]) => this.input.keyboard.on(`keydown-${key}`, () => this.stepOnce(dir)));
      this.events.once('shutdown', () => Object.keys(keys).forEach((key) => this.input.keyboard.off(`keydown-${key}`)));
    }

    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 15000, onShow: () => this.hintShown() });
    this.narrator.say(t('rules.intro'), { show: t('rules.instructions'), force: true });
    this.startPuzzle();
  }

  // ---- drawing ----
  startPuzzle() {
    const entry = this.round[this.index];
    const rtl = isRtl();
    this.puzzle = newPuzzle(entry, { rtl });
    this.start = { player: this.puzzle.player, at: [...this.puzzle.at] };
    this.plan = startPlan(entry, { rtl });
    this.rules = readRules(this.puzzle).map(sentence);
    this.lost = false;
    this.phase = 'play';
    this.boardObjects.forEach((o) => o.destroy());
    this.boardObjects = [];
    this.drawBoard();
    this.updateLooks();
    this.updateButtons();
    this.setCounter(this.index + 1, PUZZLES, this.score);
    this.report(this.snapshot());
  }

  keep(object) {
    this.boardObjects.push(object);
    return object;
  }

  // Cell centres; column and row 0 are the outer wall, drawn as the frame.
  cellX(i) {
    return this.origin.x + this.cell / 2 + ((i % this.puzzle.width) - 1) * this.cell;
  }

  cellY(i) {
    return this.origin.y + this.cell / 2 + (Math.floor(i / this.puzzle.width) - 1) * this.cell;
  }

  drawBoard() {
    const p = this.puzzle;
    const cols = p.width - 2;
    const rows = p.height - 2;
    this.cell = Math.min(96, Math.floor(AREA.width / cols), Math.floor(AREA.height / rows));
    const size = this.cell;
    this.origin = { x: AREA.x - (cols * size) / 2, y: AREA.y - (rows * size) / 2 };
    this.keep(this.add.rectangle(AREA.x, AREA.y, cols * size + 24, rows * size + 24, 0x7a5a3f).setRounded(18));
    this.board = this.keep(this.add.rectangle(AREA.x, AREA.y, cols * size, rows * size, 0x000000, 0.001).setInteractive());
    this.tag('board', this.board);
    for (let i = 0; i < p.floor.length; i++) {
      const { x: cx, y: cy } = cellOf(p, i);
      if (cx === 0 || cy === 0 || cx === p.width - 1 || cy === p.height - 1) continue;
      const x = this.cellX(i);
      const y = this.cellY(i);
      if (!p.floor[i]) {
        this.keep(this.add.rectangle(x, y, size, size, 0x7a5a3f));
        this.keep(this.add.rectangle(x, y, size - 8, size - 8, 0x9c7a5b).setRounded(10));
        continue;
      }
      const tile = this.keep(this.add.rectangle(x, y, size, size, (cx + cy) % 2 ? 0xd9efcf : 0xcbe6bf));
      this.tag(`cell:${cx}:${cy}`, tile);
    }
    this.blockSprites = p.blocks.map((block, b) => {
      const sprite = this.keep(this.add.container(this.cellX(p.at[b]), this.cellY(p.at[b])).setDepth(block.kind === 'word' ? 5 : 3));
      if (block.kind === 'word') {
        sprite.box = this.add.rectangle(0, 0, size - 8, size - 8, WORD_COLOURS[block.id]).setRounded(12).setStrokeStyle(4, 0xffffff, 0.5);
        sprite.label = this.blockFace(block.id, size - 8);
        sprite.add([sprite.box, sprite.label]);
      } else {
        sprite.ring = this.add.circle(0, 0, size * 0.44, COLORS.yellow, 0.35).setStrokeStyle(4, 0xf0a800).setVisible(false);
        // A pond fills its cell; the others stand in it.
        sprite.picture = art(this, 0, 0, { key: `rules/${block.id}`, emoji: PICTURES[block.id], size: Math.round(size * (block.id === 'pond' ? 0.84 : 0.7)) });
        sprite.add([sprite.ring, sprite.picture]);
      }
      return sprite;
    });
    this.player = this.keep(glyph(this, this.cellX(p.player), this.cellY(p.player), '🐻', Math.round(size * 0.72)).setDepth(6));
    this.tag('player', this.player);
    popIn(this, this.blockSprites.filter((s, b) => p.blocks[b].kind === 'word'), { stagger: 40, duration: 240 });
  }

  // Words in a sentence light up; goals glow; things you can walk through fade.
  updateLooks() {
    const p = this.puzzle;
    const rules = readRules(p);
    const now = qualities(p);
    const active = new Set(rules.flatMap((r) => r.blocks));
    p.blocks.forEach((block, b) => {
      const sprite = this.blockSprites[b];
      if (block.kind === 'word') {
        sprite.box.setStrokeStyle(active.has(b) ? 6 : 4, active.has(b) ? COLORS.yellow : 0xffffff, active.has(b) ? 1 : 0.5);
        sprite.setAlpha(active.has(b) ? 1 : 0.88);
        return;
      }
      const goal = now[block.id].has('goal');
      sprite.ring.setVisible(goal);
      sprite.setAlpha(goal || now[block.id].has('solid') || now[block.id].has('light') ? 1 : 0.5);
    });
    // Each sentence is a row of small blocks, read in the reading direction.
    this.panelLines.forEach((line) => line.destroy());
    if (!rules.length) {
      this.panelLines = [this.add.text(PANEL.x, PANEL.y + 56, t('rules.none'), textStyle(22, COLORS.gray)).setOrigin(0.5)];
      return;
    }
    const gap = 6;
    this.panelLines = rules.map((rule, k) => {
      const ids = [rule.noun, 'is', ...(rule.not ? ['not'] : []), rule.quality];
      const width = ids.length * PANEL_TILE + (ids.length - 1) * gap;
      const row = this.add.container(PANEL.x, PANEL.y + 70 + k * (PANEL_TILE + 12));
      ids.forEach((id, i) => {
        const x = -width / 2 + PANEL_TILE / 2 + i * (PANEL_TILE + gap);
        const tile = this.add.container(this.puzzle.rtl ? -x : x, 0);
        tile.add([this.add.rectangle(0, 0, PANEL_TILE, PANEL_TILE, WORD_COLOURS[id]).setRounded(10), this.blockFace(id, PANEL_TILE)]);
        row.add(tile);
      });
      return row;
    });
  }

  // What a rule block shows: the thing's or quality's picture, = for IS,
  // and a crossed circle for NOT. `size` is the block's width.
  blockFace(id, size) {
    const face = this.add.container(0, 0);
    const bar = Math.max(4, Math.round(size * 0.09));
    if (id === 'is') {
      face.add([-1, 1].map((side) => this.add.rectangle(0, side * bar * 1.2, size * 0.5, bar, 0xffffff).setRounded(bar / 2)));
    } else if (id === 'not') {
      const r = size * 0.3;
      face.add([this.add.circle(0, 0, r).setStrokeStyle(bar, 0xffffff), this.add.rectangle(0, 0, r * 2, bar, 0xffffff).setRotation(-Math.PI / 4)]);
    } else {
      face.add(art(this, 0, 0, { key: `rules/${id}`, emoji: PICTURES[id], size: Math.round(size * 0.68) }));
    }
    return face;
  }

  updateButtons() {
    this.undoButton.setAlpha(this.puzzle.history.length ? 1 : 0.5);
  }

  // ---- moving ----
  tapCell(x, y) {
    if (this.phase !== 'play') return;
    const p = this.puzzle;
    if (x < 1 || y < 1 || x >= p.width - 1 || y >= p.height - 1) return;
    const cell = indexOf(p, { x, y });
    const here = cellOf(p, p.player);
    const dir = Object.keys(DIRS).find((d) => DIRS[d].x === x - here.x && DIRS[d].y === y - here.y);
    if (dir && p.at.includes(cell)) {
      this.stepOnce(dir);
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
      return null;
    }
    this.slide(this.player, p.player);
    if (event.pushed.length) {
      event.pushed.forEach((b) => this.slide(this.blockSprites[b], p.at[b]));
      play(this, 'kitchen-clink', { volume: 0.25, detune: -200 });
      // Following the plan keeps it; anything else plans again.
      const next = this.plan && this.plan[0];
      if (next && next.block === event.pushed[0] && next.dir === dir) this.plan.shift();
      else this.replan();
      this.updateButtons();
    }
    if (event.rules) this.rulesChanged();
    if (event.type === 'solved') return this.solvedPuzzle();
    this.report(this.snapshot());
    return null;
  }

  // A new sentence is read out; the board shows what it does.
  rulesChanged() {
    const rules = readRules(this.puzzle);
    const fresh = rules.find((rule) => !this.rules.includes(sentence(rule)));
    this.rules = rules.map(sentence);
    this.updateLooks();
    if (!fresh) return;
    play(this, 'ding', { volume: 0.5 });
    // The box and word pulse, not the block: a pulse stops the target's
    // other tweens, and the block may still be sliding.
    fresh.blocks.forEach((b) => [this.blockSprites[b].box, this.blockSprites[b].label].forEach((part) => pulse(this, part, { to: 1.15 })));
    const key = sayKey(fresh);
    this.narrator.say(t(key), { force: true });
  }

  slide(sprite, cell) {
    this.tweens.add({ targets: sprite, x: this.cellX(cell), y: this.cellY(cell), duration: STEP_MS * 0.9 });
  }

  // Plans again a moment after the blocks settle. No way left: point at undo.
  replan() {
    this.plan = null;
    if (this.planTimer) this.planTimer.remove();
    this.planTimer = this.time.delayedCall(STEP_MS * 2, () => {
      if (this.phase !== 'play') return;
      this.plan = knownPlan(this.puzzle, this.round[this.index]) || solve(this.puzzle);
      const wasLost = this.lost;
      this.lost = !this.plan;
      if (this.lost && !wasLost) {
        this.narrator.say(t('rules.lost'), { force: true });
        pulse(this, this.undoButton, { to: 1.25 });
      }
      this.report(this.snapshot());
    });
  }

  placeAll() {
    const p = this.puzzle;
    this.slide(this.player, p.player);
    this.blockSprites.forEach((sprite, b) => this.slide(sprite, p.at[b]));
    this.rules = readRules(p).map(sentence);
    this.updateLooks();
    this.updateButtons();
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
    if (restart(this.puzzle, this.start)) this.placeAll();
  }

  hintPoint() {
    if (this.phase !== 'play') return null;
    if (this.lost) return { x: this.undoButton.x, y: this.undoButton.y };
    const tap = nextTap(this.puzzle, this.plan);
    return tap ? { x: this.cellX(tap.cell), y: this.cellY(tap.cell) } : null;
  }

  hintShown() {
    this.puzzle.hinted = true;
    this.report(this.snapshot());
  }

  // ---- the end ----
  solvedPuzzle() {
    this.phase = 'between';
    this.stopWalking();
    this.hint.pause();
    this.score += points(this.puzzle);
    this.setCounter(this.index + 1, PUZZLES, this.score);
    celebrate(this, this.player.x, this.player.y, { count: 36 });
    play(this, 'cheer', { volume: 0.5 });
    this.narrator.say(t('rules.solved'), { force: true });
    // After the last step's slide (a pulse stops the bear's other tweens).
    this.time.delayedCall(STEP_MS, () => pulse(this, this.player, { to: 1.3 }));
    this.report(this.snapshot());
    this.time.delayedCall(2200, () => {
      this.index += 1;
      if (this.index < PUZZLES) {
        this.hint.resume();
        this.startPuzzle();
      } else this.finish();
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
    const tap = this.phase === 'play' && !this.lost ? nextTap(p, this.plan) : null;
    return {
      step: this.phase,
      puzzle: this.index,
      puzzles: PUZZLES,
      score: this.score,
      width: p.width,
      height: p.height,
      rtl: p.rtl,
      player: cellOf(p, p.player),
      blocks: p.blocks.map((block, b) => ({ ...block, ...cellOf(p, p.at[b]) })),
      rules: readRules(p).map(sentence),
      pushes: p.moves,
      undo: p.history.length,
      hinted: p.hinted,
      lost: this.lost,
      tap: tap ? { ...cellOf(p, tap.cell), push: Boolean(tap.dir) } : null,
    };
  }
}
