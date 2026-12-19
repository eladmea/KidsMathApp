// Rule Blocks (ages 9-10): a grid puzzle where some of the rules are word
// blocks you can push. Every thing has an everyday rule: rocks, trees and
// the pond are SOLID (the bear can't go through), honey is the GOAL. A
// sentence of blocks on the board changes that: "ROCK IS LIGHT" lets the
// bear push rocks, "POND IS NOT SOLID" lets it walk over the pond, "TREE IS
// GOAL" makes a tree the way out. Reading the sentence (and the NOT in it)
// is the learning; seeing which sentence to build or break is the puzzle.
//
// Sentences read in the language's direction (left to right, or right to
// left in Hebrew, where the map is mirrored so the same puzzle works) and
// top to bottom: NOUN IS QUALITY, or NOUN IS NOT QUALITY. A NOT always wins
// over an IS. Word blocks can always be pushed. Pushing needs an empty floor
// cell at the end of the row. Undo and restart are free; a puzzle is worth
// 2 points, 1 if the hint had to show the way.
//
// A map is a list of strings: '#' wall, '.' floor, '@' the bear; things are
// lower case (r rock, t tree, p pond, h honey); words are upper case nouns
// (R T P H), '=' IS, '!' NOT, and the qualities S SOLID, L LIGHT, G GOAL.

export const PUZZLES = 3;
export const POINTS = 2;
export const TOTAL = PUZZLES * POINTS;
// The most positions the solver looks at before it gives up (the hint then
// points at undo). Kept small: it runs on a tablet after every push.
export const SOLVE_LIMIT = 1500;

export const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const DIR_NAMES = Object.keys(DIRS);

export const NOUNS = { r: 'rock', t: 'tree', p: 'pond', h: 'honey' };
export const QUALITIES = { S: 'solid', L: 'light', G: 'goal' };
const WORDS = { R: 'rock', T: 'tree', P: 'pond', H: 'honey', '=': 'is', '!': 'not', S: 'solid', L: 'light', G: 'goal' };
// What every thing is when no sentence says otherwise.
export const EVERYDAY = { rock: ['solid'], tree: ['solid'], pond: ['solid'], honey: ['goal'] };
const NOUN_WORDS = new Set(Object.values(NOUNS));
const QUALITY_WORDS = new Set(Object.values(QUALITIES));

// Three stages, a map picked from each: 1 builds a sentence with IS, 2 puts
// a NOT in one, 3 needs two changes. `moves` is a way through (u d l r, the
// bear's steps), so the hint can start at once; the tests check it works.
// prettier-ignore
export const MAPS = [
  [
    // ROCK IS LIGHT, then push the rock out of the doorway.
    { map: ['##########', '#....#.h.#', '#R=..r...#', '#....#...#', '#@.L.#...#', '#....#...#', '##########'], moves: 'drruururrur' },
    // The honey is walled in: TREE IS GOAL.
    { map: ['##########', '#.....#h##', '#.T=..####', '#........#', '#..@..G..#', '#.t......#', '##########'], moves: 'ullurddrdrrruruldluddlll' },
  ],
  [
    // POND IS SOLID anyway: POND IS NOT SOLID, and walk across.
    { map: ['#########', '#P=.S...#', '#.....!.#', '#.@.....#', '#ppppppp#', '#...h...#', '#########'], moves: 'rrrrrullldludddr' },
    // ROCK IS NOT SOLID, and walk through the rock.
    { map: ['#########', '#.......#', '#R=.S...#', '#.....!.#', '#.@.....#', '####r####', '#h......#', '#########'], moves: 'rrrrrullldludrddlll' },
  ],
  [
    // POND IS NOT SOLID to reach the rock, then ROCK IS LIGHT to move it.
    { map: ['#########', '#R=..L..#', '#.@.!...#', '#P=..S..#', '#ppppppp#', '###r#####', '#h......#', '#.......#', '#########'], moves: 'rurdrrulldrrdldllddll' },
    // HONEY IS NOT GOAL, behind a rock: break the NOT, or find another goal.
    { map: ['#########', '#.H.....#', '#.=.R=..#', '#.!.....#', '#.G.L.@.#', '####r####', '#.h.....#', '#.......#', '#########'], moves: 'llurrulluldrdlrdd' },
  ],
];

export function allMaps() {
  return MAPS.flat();
}

// A map turned into cells and blocks. `rtl` mirrors it, so sentences that
// read left to right in English read right to left in Hebrew.
export function parseMap(entry, { rtl = false } = {}) {
  const rows = rtl ? entry.map.map((row) => [...row].reverse().join('')) : entry.map;
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const floor = [];
  const blocks = [];
  let player = null;
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const ch = row[x] || '#';
      const i = y * width + x;
      floor[i] = ch !== '#';
      if (ch === '@') player = i;
      else if (NOUNS[ch]) blocks.push({ kind: 'thing', id: NOUNS[ch] });
      else if (WORDS[ch]) blocks.push({ kind: 'word', id: WORDS[ch] });
      if (NOUNS[ch] || WORDS[ch]) blocks[blocks.length - 1].start = i;
    }
  });
  const at = blocks.map((b) => b.start);
  blocks.forEach((b) => delete b.start);
  return { width, height, floor, blocks, at, player, rtl };
}

export function newPuzzle(entry, { rtl = false } = {}) {
  return { ...parseMap(entry, { rtl }), moves: 0, history: [], hinted: false };
}

export function newRound(rng = Math.random, maps = MAPS) {
  return maps.map((stage) => stage[Math.floor(rng() * stage.length)]);
}

const LETTERS = { u: 'up', d: 'down', l: 'left', r: 'right' };
const MIRROR = { up: 'up', down: 'down', left: 'right', right: 'left' };

// The bear's steps through a map, mirrored for right to left.
export function mapMoves(entry, { rtl = false } = {}) {
  return [...(entry.moves || '')].map((c) => (rtl ? MIRROR[LETTERS[c]] : LETTERS[c]));
}

// The pushes of the map's own way through, for the hint at the start.
export function startPlan(entry, { rtl = false } = {}) {
  const copy = newPuzzle(entry, { rtl });
  const plan = [];
  for (const dir of mapMoves(entry, { rtl })) {
    const event = move(copy, dir);
    if (event.type === 'blocked') return null;
    if (event.pushed && event.pushed.length) plan.push({ block: event.pushed[0], dir });
  }
  return solved(copy) ? plan : null;
}

// The rest of the map's own way, if the blocks are where it had them (after
// an undo or a restart); null otherwise.
export function knownPlan(puzzle, entry) {
  const copy = newPuzzle(entry, { rtl: puzzle.rtl });
  const plan = startPlan(entry, { rtl: puzzle.rtl }) || [];
  const same = () => copy.at.every((cell, b) => cell === puzzle.at[b]);
  for (let k = 0; k <= plan.length; k++) {
    if (same()) {
      const rest = plan.slice(k);
      const tap = nextTap(puzzle, rest);
      if (tap && (tap.dir || walkTo(puzzle, tap.cell))) return rest;
    }
    if (k === plan.length) break;
    const { block, dir } = plan[k];
    const back = { up: 'down', down: 'up', left: 'right', right: 'left' }[dir];
    copy.player = step(copy, copy.at[block], back);
    move(copy, dir);
  }
  return null;
}

export function cellOf(puzzle, i) {
  return { x: i % puzzle.width, y: Math.floor(i / puzzle.width) };
}

export function indexOf(puzzle, { x, y }) {
  return y * puzzle.width + x;
}

function step(puzzle, cell, dir) {
  const { x, y } = cellOf(puzzle, cell);
  const nx = x + DIRS[dir].x;
  const ny = y + DIRS[dir].y;
  if (nx < 0 || ny < 0 || nx >= puzzle.width || ny >= puzzle.height) return -1;
  return ny * puzzle.width + nx;
}

function occupants(puzzle, at) {
  const where = new Map();
  at.forEach((cell, b) => where.set(cell, b));
  return where;
}

// Every sentence on the board: { noun, not, quality, blocks }.
export function readRules(puzzle, at = puzzle.at) {
  const where = occupants(puzzle, at);
  const wordAt = (cell) => {
    const b = where.get(cell);
    return b !== undefined && puzzle.blocks[b].kind === 'word' ? b : null;
  };
  const rules = [];
  const across = puzzle.rtl ? 'left' : 'right';
  at.forEach((cell, b) => {
    const block = puzzle.blocks[b];
    if (block.kind !== 'word' || !NOUN_WORDS.has(block.id)) return;
    for (const dir of [across, 'down']) {
      const used = [b];
      let next = step(puzzle, cell, dir);
      const is = next >= 0 ? wordAt(next) : null;
      if (is === null || puzzle.blocks[is].id !== 'is') continue;
      used.push(is);
      next = step(puzzle, next, dir);
      let word = next >= 0 ? wordAt(next) : null;
      let not = false;
      if (word !== null && puzzle.blocks[word].id === 'not') {
        not = true;
        used.push(word);
        next = step(puzzle, next, dir);
        word = next >= 0 ? wordAt(next) : null;
      }
      if (word === null || !QUALITY_WORDS.has(puzzle.blocks[word].id)) continue;
      used.push(word);
      rules.push({ noun: block.id, not, quality: puzzle.blocks[word].id, blocks: used });
    }
  });
  return rules;
}

// What each thing is now: the everyday rule, plus every IS, minus every NOT.
export function qualities(puzzle, at = puzzle.at) {
  const now = Object.fromEntries(Object.entries(EVERYDAY).map(([noun, list]) => [noun, new Set(list)]));
  const rules = readRules(puzzle, at);
  rules.filter((r) => !r.not).forEach((r) => now[r.noun].add(r.quality));
  rules.filter((r) => r.not).forEach((r) => now[r.noun].delete(r.quality));
  return now;
}

const has = (now, block, quality) => block.kind === 'thing' && now[block.id].has(quality);
const pushable = (now, block) => block.kind === 'word' || has(now, block, 'light');
const blocking = (now, block) => block.kind === 'word' || has(now, block, 'solid') || has(now, block, 'light');

export function onGoal(puzzle, at = puzzle.at, player = puzzle.player, now = qualities(puzzle, at)) {
  return at.some((cell, b) => cell === player && has(now, puzzle.blocks[b], 'goal'));
}

export function solved(puzzle) {
  return onGoal(puzzle);
}

// One step of the bear. Returns { type: 'blocked' | 'walk' | 'push' |
// 'solved', pushed: [block...], rules: whether a sentence changed }.
export function move(puzzle, dir) {
  const result = tryMove(puzzle, puzzle.at, puzzle.player, dir);
  if (!result) return { type: 'blocked' };
  if (result.pushed.length) {
    puzzle.history.push({ player: puzzle.player, at: [...puzzle.at] });
    puzzle.moves += 1;
  }
  const before = ruleKey(puzzle);
  puzzle.player = result.player;
  puzzle.at = result.at;
  const changed = result.pushed.length > 0 && ruleKey(puzzle) !== before;
  if (solved(puzzle)) return { type: 'solved', pushed: result.pushed, rules: changed };
  return { type: result.pushed.length ? 'push' : 'walk', pushed: result.pushed, rules: changed };
}

function ruleKey(puzzle) {
  return readRules(puzzle)
    .map((r) => `${r.noun}${r.not ? '!' : '='}${r.quality}`)
    .sort()
    .join(',');
}

// Where a step leads, without changing the puzzle (null when blocked).
function tryMove(puzzle, at, player, dir, now = qualities(puzzle, at), where = occupants(puzzle, at)) {
  const target = step(puzzle, player, dir);
  if (target < 0 || !puzzle.floor[target]) return null;
  const first = where.get(target);
  if (first === undefined) return { player: target, at, pushed: [] };
  const block = puzzle.blocks[first];
  if (has(now, block, 'goal')) return { player: target, at, pushed: [] };
  if (!blocking(now, block)) return { player: target, at, pushed: [] };
  if (!pushable(now, block)) return null;
  // A row of pushable blocks moves together into the empty cell after it.
  const row = [];
  let cell = target;
  while (where.has(cell)) {
    const b = where.get(cell);
    if (!pushable(now, puzzle.blocks[b])) return null;
    row.push(b);
    cell = step(puzzle, cell, dir);
    if (cell < 0 || !puzzle.floor[cell]) return null;
  }
  const next = [...at];
  row.forEach((b) => (next[b] = step(puzzle, at[b], dir)));
  return { player: target, at: next, pushed: row };
}

export function undo(puzzle) {
  const last = puzzle.history.pop();
  if (!last) return false;
  puzzle.player = last.player;
  puzzle.at = last.at;
  return true;
}

export function restart(puzzle, start) {
  if (puzzle.history.length === 0 && puzzle.player === start.player) return false;
  puzzle.history.push({ player: puzzle.player, at: [...puzzle.at] });
  puzzle.player = start.player;
  puzzle.at = [...start.at];
  return true;
}

export function points(puzzle) {
  return puzzle.hinted ? POINTS - 1 : POINTS;
}

// The cells the bear can walk to without pushing anything, with the path.
function walkable(puzzle, at, from, now) {
  const where = occupants(puzzle, at);
  const back = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const cell = queue.shift();
    // A goal ends the walk there (the puzzle is solved).
    const here = where.get(cell);
    if (cell !== from && here !== undefined && has(now, puzzle.blocks[here], 'goal')) continue;
    for (const dir of DIR_NAMES) {
      const next = step(puzzle, cell, dir);
      if (next < 0 || !puzzle.floor[next] || back.has(next)) continue;
      const b = where.get(next);
      if (b !== undefined && !has(now, puzzle.blocks[b], 'goal') && blocking(now, puzzle.blocks[b])) continue;
      back.set(next, { from: cell, dir });
      queue.push(next);
    }
  }
  return back;
}

function pathTo(back, to) {
  if (!back.has(to)) return null;
  const path = [];
  for (let c = to; back.get(c); c = back.get(c).from) path.unshift(back.get(c).dir);
  return path;
}

// The steps from the bear to a cell, without pushing (null if it can't).
export function walkTo(puzzle, to) {
  return pathTo(walkable(puzzle, puzzle.at, puzzle.player, qualities(puzzle)), to);
}

// The fewest pushes to the goal, breadth first over "where the bear can be"
// and "where the blocks are". Returns [{ block, dir }...] (an empty list:
// just walk to the goal), or null if it can't be done (or takes too long).
export function solve(puzzle, limit = SOLVE_LIMIT) {
  const seen = new Set();
  let layer = [{ at: puzzle.at, player: puzzle.player, push: null, parent: null }];
  let looked = 0;
  const planOf = (node) => {
    const plan = [];
    for (let n = node; n.push; n = n.parent) plan.unshift(n.push);
    return plan;
  };
  while (layer.length) {
    const next = [];
    for (const node of layer) {
      const now = qualities(puzzle, node.at);
      if (onGoal(puzzle, node.at, node.player, now)) return planOf(node);
      const region = walkable(puzzle, node.at, node.player, now);
      let low = Infinity;
      for (const c of region.keys()) if (c < low) low = c;
      const key = `${low}|${node.at.join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (++looked > limit) return null;
      const where = occupants(puzzle, node.at);
      for (const c of region.keys()) if (where.has(c) && has(now, puzzle.blocks[where.get(c)], 'goal')) return planOf(node);
      for (const stand of region.keys()) {
        for (const dir of DIR_NAMES) {
          const target = step(puzzle, stand, dir);
          if (target < 0 || !where.has(target)) continue;
          const result = tryMove(puzzle, node.at, stand, dir, now, where);
          if (!result || !result.pushed.length) continue;
          next.push({ at: result.at, player: result.player, push: { block: where.get(target), dir }, parent: node });
        }
      }
    }
    layer = next;
  }
  return null;
}

// The next cell to tap: { cell, dir } pushes the block there now; { cell,
// dir: null } walks to the spot to push from (or to the goal); null: no plan.
export function nextTap(puzzle, plan) {
  if (!plan) return null;
  const now = qualities(puzzle);
  if (!plan.length) {
    const goal = puzzle.at.find((cell, b) => has(now, puzzle.blocks[b], 'goal') && walkTo(puzzle, cell));
    return goal === undefined ? null : { cell: goal, dir: null };
  }
  const { block, dir } = plan[0];
  const cell = puzzle.at[block];
  const back = { up: 'down', down: 'up', left: 'right', right: 'left' }[dir];
  const stand = step(puzzle, cell, back);
  return stand === puzzle.player ? { cell, dir } : { cell: stand, dir: null };
}
