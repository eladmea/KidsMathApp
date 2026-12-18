// Number Snake (ages 5-8): steer a growing snake around a board and eat the
// numbers in order: 1, 2, 3 ... 10, or counting by 2s, 5s or 10s, or the
// letters of the alphabet. The order is the move: the next one makes the
// snake longer, any other makes it shorter. Running into a wall or its own
// tail costs a heart (the snake starts again in the middle); with no hearts
// left the round ends. Steering a longer and faster snake is the game skill.
//
// The board is a grid of cells { x, y }; the snake is a list of cells, head
// first. step() moves it one cell and says what happened.

export const COLS = 14;
export const ROWS = 7;
export const HEARTS = 3;
export const START_LENGTH = 3;
export const FOODS = 3; // the next one and two others
// Seconds per cell: slow at first, a little faster with each bite.
export const TICK = { start: 0.42, step: 0.015, min: 0.26 };

export const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

const range = (from, to, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

// kind 'numbers': `steps` are the counts a round may use (one is picked).
// kind 'letters': ten letters of the alphabet in a row.
export const LEVELS = {
  count: { kind: 'numbers', steps: [1] },
  skip: { kind: 'numbers', steps: [2, 5, 10] },
  letters: { kind: 'letters' },
};
export const GOAL = 10;

export function getLevel(levelId) {
  return LEVELS[levelId] || LEVELS.count;
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

// What one round eats, in order, and the others that may lie around.
export function roundTargets(level, alphabet = [], rng = Math.random) {
  if (level.kind === 'letters') {
    const start = Math.floor(rng() * (alphabet.length - GOAL + 1));
    return { step: null, targets: alphabet.slice(start, start + GOAL), pool: alphabet.slice(start, start + GOAL) };
  }
  const step = pick(level.steps, rng);
  const targets = range(step, step * GOAL, step);
  return { step, targets, pool: targets };
}

// Every label a level can say (for the voice list).
export function allLabels(level, alphabet = []) {
  if (level.kind === 'letters') return [...alphabet];
  return [...new Set(level.steps.flatMap((step) => range(step, step * GOAL, step)))];
}

const same = (a, b) => a.x === b.x && a.y === b.y;
const inside = (cell) => cell.x >= 0 && cell.x < COLS && cell.y >= 0 && cell.y < ROWS;

export function startSnake() {
  const y = Math.floor(ROWS / 2);
  return Array.from({ length: START_LENGTH }, (_, i) => ({ x: 3 - i, y }));
}

export function newGame(level, alphabet = [], rng = Math.random) {
  const { step, targets, pool } = roundTargets(level, alphabet, rng);
  const game = {
    step,
    targets,
    pool,
    index: 0,
    snake: startSnake(),
    dir: 'right',
    turns: [],
    foods: [],
    hearts: HEARTS,
    clean: 0,
    slip: false,
    wrong: 0,
    crashes: 0,
    rng,
  };
  fillFoods(game);
  return game;
}

export const target = (game) => game.targets[game.index];
export const done = (game) => game.index >= game.targets.length || game.hearts <= 0;
export const tickSeconds = (game) => Math.max(TICK.min, TICK.start - game.index * TICK.step);

// Free cells at least 3 steps from the head (so a food never appears right
// in front of it) and not on the snake or another food.
function freeCells(game) {
  const head = game.snake[0];
  const cells = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const cell = { x, y };
      if (Math.abs(x - head.x) + Math.abs(y - head.y) < 3) continue;
      if (game.snake.some((s) => same(s, cell)) || game.foods.some((f) => same(f, cell))) continue;
      cells.push(cell);
    }
  }
  return cells;
}

// Puts the next one on the board, then others from the round up to FOODS.
export function fillFoods(game) {
  if (game.index >= game.targets.length) {
    game.foods = [];
    return;
  }
  const want = target(game);
  if (!game.foods.some((f) => f.value === want)) game.foods.push({ ...pick(freeCells(game), game.rng), value: want });
  const others = game.pool.filter((v) => v !== want && !game.foods.some((f) => f.value === v));
  while (game.foods.length < FOODS && others.length) {
    const value = others.splice(Math.floor(game.rng() * others.length), 1)[0];
    game.foods.push({ ...pick(freeCells(game), game.rng), value });
  }
}

// Ask to turn; it happens on the next steps, in order. A turn straight back
// (or the way it already goes) is ignored.
export function turn(game, dir) {
  const last = game.turns.length ? game.turns[game.turns.length - 1] : game.dir;
  if (!DIRS[dir] || dir === last || dir === OPPOSITE[last]) return false;
  if (game.turns.length < 2) game.turns.push(dir);
  return true;
}

// The way to turn for a tap on `cell`: across the way the snake goes.
export function turnToward(game, cell) {
  const head = game.snake[0];
  const going = game.turns.length ? game.turns[game.turns.length - 1] : game.dir;
  if (going === 'left' || going === 'right') {
    if (cell.y < head.y) return 'up';
    if (cell.y > head.y) return 'down';
  } else {
    if (cell.x < head.x) return 'left';
    if (cell.x > head.x) return 'right';
  }
  return null;
}

// One step. Returns { type: 'move' } · { type: 'eat', value } ·
// { type: 'wrong', value, want } · { type: 'crash' } · { type: 'won' }.
export function step(game) {
  if (game.turns.length) game.dir = game.turns.shift();
  const d = DIRS[game.dir];
  const head = game.snake[0];
  const next = { x: head.x + d.x, y: head.y + d.y };
  // Moving into the cell the tail leaves is fine.
  const body = game.snake.slice(0, -1);
  if (!inside(next) || body.some((s) => same(s, next))) {
    game.hearts -= 1;
    game.crashes += 1;
    game.slip = true;
    game.snake = startSnake();
    game.dir = 'right';
    game.turns = [];
    game.foods = game.foods.filter((f) => !game.snake.some((s) => same(s, f)));
    fillFoods(game);
    return { type: 'crash' };
  }
  game.snake.unshift(next);
  const food = game.foods.find((f) => same(f, next));
  if (!food) {
    game.snake.pop();
    return { type: 'move' };
  }
  game.foods = game.foods.filter((f) => f !== food);
  if (food.value === target(game)) {
    // Grows: the tail stays.
    if (!game.slip) game.clean += 1;
    game.slip = false;
    game.index += 1;
    fillFoods(game);
    return game.index >= game.targets.length ? { type: 'won', value: food.value } : { type: 'eat', value: food.value };
  }
  // The wrong one: one shorter (never under 2 long).
  game.snake.pop();
  game.snake.splice(Math.max(2, game.snake.length - 1));
  game.wrong += 1;
  game.slip = true;
  fillFoods(game);
  return { type: 'wrong', value: food.value, want: target(game) };
}
