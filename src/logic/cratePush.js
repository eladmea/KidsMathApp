// Crate Push (ages 7-10): push numbered crates onto coloured marks. Every
// group of marks has a target: the crates on it must add up to it (or, for
// 9-10, multiply to it). Some crates are spares, so choosing which ones is
// the sum; getting them there without pushing one into a corner is the
// planning. Undo is free; a group filled with the wrong numbers costs the
// puzzle's bonus point. Three puzzles a round, each worth 2 (1 after a
// wrong sum).
//
// A map is a list of strings: '#' wall, '.' floor, '@' the player, 'o' a
// crate, a letter (a, b) a mark of that group. The numbers are drawn fresh
// each time, and a solver checks the puzzle can still be done.

export const PUZZLES = 3;
export const POINTS = 2;
export const TOTAL = PUZZLES * POINTS;
// The most positions the solver looks at before it gives up (the game then
// just doesn't hint).
export const SOLVE_LIMIT = 20000;

export const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const DIR_NAMES = Object.keys(DIRS);
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
const opposite = (dir) => OPPOSITE[dir];

// Three stages, a map picked from each. `groups`: the op of each mark letter.
// prettier-ignore
const BUILDER_MAPS = [
  [
    { map: ['#######', '#.....#', '#.o.o.#', '#..@..#', '#.o...#', '#.aa..#', '#######'], groups: { a: '+' } },
    { map: ['########', '#......#', '#.o..o.#', '#..@...#', '#...o..#', '#..aa..#', '########'], groups: { a: '+' } },
  ],
  [
    { map: ['########', '#......#', '#.oo...#', '#..@.o.#', '#.o..o.#', '#aa..bb#', '########'], groups: { a: '+', b: '+' } },
    { map: ['#########', '#a.....b#', '#a.o.o.b#', '#...@...#', '#.o.o.o.#', '#.......#', '#########'], groups: { a: '+', b: '+' } },
  ],
  [
    { map: ['#########', '###...###', '#.oo.o..#', '#.o.@.o.#', '#..#.#..#', '#.aa.bb.#', '#.......#', '#########'], groups: { a: '+', b: '+' } },
    { map: ['#########', '#...#...#', '#.o.#.o.#', '#..o.o..#', '#.@...o.#', '#.aa.bb.#', '#########'], groups: { a: '+', b: '+' } },
  ],
];
// prettier-ignore
const MASTER_MAPS = [
  [
    { map: ['########', '#......#', '#.o.o..#', '#..@.o.#', '#.o....#', '#.aaa..#', '########'], groups: { a: '+' } },
    { map: ['#######', '#.....#', '#.o.o.#', '#..@..#', '#.o.o.#', '#.aa..#', '#######'], groups: { a: 'x' } },
  ],
  [
    { map: ['#########', '#a.....b#', '#a.o.o.b#', '#...@...#', '#.o.o.o.#', '#.......#', '#########'], groups: { a: 'x', b: '+' } },
    { map: ['########', '#......#', '#.oo...#', '#..@.o.#', '#.o..o.#', '#aa..bb#', '########'], groups: { a: '+', b: 'x' } },
  ],
  [
    { map: ['#########', '#...#...#', '#.o.#.o.#', '#..o.o..#', '#.@.o.o.#', '#.aa.bbb#', '#########'], groups: { a: 'x', b: '+' } },
    { map: ['#########', '###...###', '#.o.o.o.#', '#.oo@.o.#', '#..#.#..#', '#.aaa.bb#', '#.......#', '#########'], groups: { a: '+', b: 'x' } },
  ],
];

// sum: the range of crate numbers for a + group; times: for an x group;
// least: the smallest target a + group may have (so it takes some adding).
export const LEVELS = {
  builders: { maps: BUILDER_MAPS, sum: [2, 9], times: [2, 9], least: 7 },
  masters: { maps: MASTER_MAPS, sum: [2, 9], times: [2, 9], least: 12 },
};

export function getLevel(levelId) {
  return LEVELS[levelId] || LEVELS.builders;
}

export const allMaps = (level) => level.maps.flat();

const between = ([lo, hi], rng) => lo + Math.floor(rng() * (hi - lo + 1));
const shuffled = (list, rng) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export const combine = (op, values) => (op === 'x' ? values.reduce((a, b) => a * b, 1) : values.reduce((a, b) => a + b, 0));

// The fixed parts of a map: walls, marks by group, where crates start.
export function parseMap(entry) {
  const rows = entry.map;
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const floor = [];
  const marks = {};
  const crates = [];
  let player = null;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = rows[y][x] || '#';
      floor.push(ch !== '#' && ch !== ' ');
      const i = y * width + x;
      if (ch === '@') player = i;
      else if (ch === 'o') crates.push(i);
      else if (/[a-z]/.test(ch)) (marks[ch] = marks[ch] || []).push(i);
    }
  }
  const groups = Object.keys(marks)
    .sort()
    .map((id) => ({ id, op: entry.groups[id] || '+', marks: marks[id] }));
  return { width, height, floor, groups, crates, player };
}

// Numbers for the crates: the right ones for each group, the rest spares.
function drawNumbers(board, level, rng) {
  const order = shuffled(board.crates.map((_, i) => i), rng);
  const values = board.crates.map(() => 0);
  const groups = board.groups.map((group) => {
    const range = group.op === 'x' ? level.times : level.sum;
    const picked = order.splice(0, group.marks.length);
    for (let tries = 0; tries < 20; tries++) {
      picked.forEach((i) => (values[i] = between(range, rng)));
      if (group.op === 'x' || combine('+', picked.map((i) => values[i])) >= level.least) break;
    }
    return { ...group, target: combine(group.op, picked.map((i) => values[i])) };
  });
  order.forEach((i) => (values[i] = between(level.sum, rng)));
  return { values, groups };
}

// A puzzle ready to play. Tries new numbers until the solver can finish it.
export function newPuzzle(entry, level, rng = Math.random) {
  const board = parseMap(entry);
  let last = null;
  for (let tries = 0; tries < 30; tries++) {
    const { values, groups } = drawNumbers(board, level, rng);
    const puzzle = { ...board, groups, values, crates: [...board.crates], player: board.player, moves: 0, history: [], wrong: 0, wrongSeen: [] };
    last = puzzle;
    if (solve(puzzle)) return puzzle;
  }
  return last;
}

// A round: one map from each stage, in order.
export function newRound(level, rng = Math.random) {
  return level.maps.map((stage) => stage[Math.floor(rng() * stage.length)]);
}

const step = (puzzle, cell, dir) => {
  const d = DIRS[dir];
  const x = (cell % puzzle.width) + d.x;
  const y = Math.floor(cell / puzzle.width) + d.y;
  if (x < 0 || y < 0 || x >= puzzle.width || y >= puzzle.height) return -1;
  return y * puzzle.width + x;
};
const open = (puzzle, cell) => cell >= 0 && puzzle.floor[cell];

export const cellOf = (puzzle, i) => ({ x: i % puzzle.width, y: Math.floor(i / puzzle.width) });
export const indexOf = (puzzle, { x, y }) => y * puzzle.width + x;

// How each group stands: the numbers on its marks and whether it is right.
export function groupState(puzzle, group) {
  const on = group.marks.map((m) => puzzle.crates.indexOf(m)).map((c) => (c < 0 ? null : puzzle.values[c]));
  const full = on.every((v) => v !== null);
  const result = full ? combine(group.op, on) : null;
  return { id: group.id, op: group.op, target: group.target, on, full, result, right: full && result === group.target };
}

export const solved = (puzzle) => puzzle.groups.every((g) => groupState(puzzle, g).right);

// One step of the player. Pushing a crate moves it too, if the cell behind
// it is free. Returns what happened.
export function move(puzzle, dir) {
  const next = step(puzzle, puzzle.player, dir);
  if (!open(puzzle, next)) return { type: 'blocked' };
  const crate = puzzle.crates.indexOf(next);
  if (crate < 0) {
    puzzle.player = next;
    return { type: 'walk' };
  }
  const beyond = step(puzzle, next, dir);
  if (!open(puzzle, beyond) || puzzle.crates.includes(beyond)) return { type: 'blocked' };
  puzzle.history.push({ player: puzzle.player, crates: [...puzzle.crates] });
  puzzle.crates[crate] = beyond;
  puzzle.player = next;
  puzzle.moves += 1;
  const event = { type: 'push', crate, to: beyond };
  // The group the crate landed in, if it is now full.
  const landed = puzzle.groups.find((g) => g.marks.includes(beyond));
  const state = landed && groupState(puzzle, landed);
  if (state && state.full && !state.right) {
    // A wrong sum counts once per set of numbers.
    const key = `${state.id}:${[...state.on].sort((a, b) => a - b).join(',')}`;
    if (!puzzle.wrongSeen.includes(key)) {
      puzzle.wrongSeen.push(key);
      puzzle.wrong += 1;
    }
    return { ...event, type: 'wrong', group: state };
  }
  if (solved(puzzle)) return { ...event, type: 'solved' };
  if (state && state.right) return { ...event, type: 'group', group: state };
  return event;
}

export function undo(puzzle) {
  const last = puzzle.history.pop();
  if (!last) return false;
  puzzle.player = last.player;
  puzzle.crates = last.crates;
  return true;
}

export function restart(puzzle, start) {
  puzzle.player = start.player;
  puzzle.crates = [...start.crates];
  puzzle.history = [];
}

export const points = (puzzle) => (solved(puzzle) ? (puzzle.wrong ? POINTS - 1 : POINTS) : 0);

// The cells the player can walk to without pushing, from `from`.
function reach(puzzle, from, crates) {
  const seen = new Set([from]);
  const queue = [from];
  const blocked = new Set(crates);
  while (queue.length) {
    const cell = queue.shift();
    for (const dir of DIR_NAMES) {
      const next = step(puzzle, cell, dir);
      if (open(puzzle, next) && !blocked.has(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

// The shortest walk from the player to `to` (a list of directions), or null.
export function walkTo(puzzle, to) {
  if (to === puzzle.player) return [];
  const blocked = new Set(puzzle.crates);
  const back = new Map([[puzzle.player, null]]);
  const queue = [puzzle.player];
  while (queue.length) {
    const cell = queue.shift();
    for (const dir of DIR_NAMES) {
      const next = step(puzzle, cell, dir);
      if (!open(puzzle, next) || blocked.has(next) || back.has(next)) continue;
      back.set(next, { from: cell, dir });
      if (next === to) {
        const path = [];
        for (let c = to; back.get(c); c = back.get(c).from) path.unshift(back.get(c).dir);
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

// Cells a crate can still be pushed from to some mark (found by pulling
// back from every mark). A crate anywhere else is stuck for good.
function liveCells(puzzle) {
  if (puzzle.live) return puzzle.live;
  const live = new Set();
  const queue = puzzle.groups.flatMap((g) => g.marks);
  queue.forEach((m) => live.add(m));
  while (queue.length) {
    const cell = queue.shift();
    for (const dir of DIR_NAMES) {
      const from = step(puzzle, cell, dir);
      const stand = open(puzzle, from) ? step(puzzle, from, dir) : -1;
      if (open(puzzle, from) && open(puzzle, stand) && !live.has(from)) {
        live.add(from);
        queue.push(from);
      }
    }
  }
  Object.defineProperty(puzzle, 'live', { value: live, enumerable: false, writable: true });
  return live;
}

// Ways to fill every group: for each mark, the crate that goes on it.
// Crates in `skip` (stuck ones) are left out.
export function assignments(puzzle, skip = new Set(), cap = 400) {
  const out = [];
  const fill = (g, used, plan) => {
    if (out.length >= cap) return;
    if (g === puzzle.groups.length) {
      out.push(plan);
      return;
    }
    const group = puzzle.groups[g];
    const pick = (tuple) => {
      if (out.length >= cap) return;
      if (tuple.length === group.marks.length) {
        if (combine(group.op, tuple.map((c) => puzzle.values[c])) !== group.target) return;
        const next = new Map(plan);
        tuple.forEach((c, i) => next.set(c, group.marks[i]));
        fill(g + 1, new Set([...used, ...tuple]), next);
        return;
      }
      for (let c = 0; c < puzzle.crates.length; c++) {
        if (!used.has(c) && !skip.has(c) && !tuple.includes(c)) pick([...tuple, c]);
      }
    };
    pick([]);
  };
  fill(0, new Set(), new Map());
  return out;
}

const distance = (puzzle, a, b) => Math.abs((a % puzzle.width) - (b % puzzle.width)) + Math.abs(Math.floor(a / puzzle.width) - Math.floor(b / puzzle.width));

// A crate that can never move again: on a dead cell (a corner, or along a
// wall with no mark), or part of a 2 x 2 block of crates and walls.
function frozen(puzzle, crates, c) {
  const at = crates[c];
  if (!liveCells(puzzle).has(at)) return true;
  const solid = (cell) => !open(puzzle, cell) || crates.includes(cell);
  for (const [h, v] of [['left', 'up'], ['up', 'right'], ['right', 'down'], ['down', 'left']]) {
    const side = step(puzzle, at, h);
    const top = step(puzzle, at, v);
    if (solid(side) && solid(top) && solid(step(puzzle, side, v))) {
      // A block is only stuck if some crate in it is not on a mark.
      const block = [at, side, top, step(puzzle, side, v)].filter((cell) => crates.includes(cell));
      const marks = new Set(puzzle.groups.flatMap((g) => g.marks));
      if (block.some((cell) => !marks.has(cell))) return true;
    }
  }
  return false;
}

// Stuck: the crates that can still move (or already sit on a mark) can no
// longer fill every group. Undo is the way out.
export function stuck(puzzle) {
  const marks = new Set(puzzle.groups.flatMap((g) => g.marks));
  const skip = new Set(puzzle.crates.map((_, c) => c).filter((c) => !marks.has(puzzle.crates[c]) && frozen(puzzle, puzzle.crates, c)));
  return skip.size > 0 && assignments(puzzle, skip, 1).length === 0;
}

// A small binary heap of { score, ... }.
function heap() {
  const items = [];
  return {
    get size() {
      return items.length;
    },
    push(item) {
      items.push(item);
      for (let i = items.length - 1; i > 0; ) {
        const up = (i - 1) >> 1;
        if (items[up].score <= items[i].score) break;
        [items[up], items[i]] = [items[i], items[up]];
        i = up;
      }
    },
    pop() {
      const top = items[0];
      const last = items.pop();
      if (items.length) {
        items[0] = last;
        for (let i = 0; ; ) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < items.length && items[l].score < items[m].score) m = l;
          if (r < items.length && items[r].score < items[m].score) m = r;
          if (m === i) break;
          [items[m], items[i]] = [items[i], items[m]];
          i = m;
        }
      }
      return top;
    },
  };
}

function wrongFill(puzzle, group, crates) {
  const state = groupState({ ...puzzle, crates }, group);
  return state.full && !state.right;
}

// Pushes every crate of `plan` onto its mark: a best-first search that
// tries the pushes bringing crates closest to their marks first.
function solvePlan(puzzle, plan, limit) {
  const goal = [...plan.entries()];
  const far = (crates) => goal.reduce((sum, [c, mark]) => sum + distance(puzzle, crates[c], mark), 0);
  const keyOf = (crates, region) => `${crates.join(',')}|${Math.min(...region)}`;
  const startKey = keyOf(puzzle.crates, reach(puzzle, puzzle.player, puzzle.crates));
  const parents = new Map([[startKey, null]]);
  const queue = heap();
  queue.push({ score: 0, crates: puzzle.crates, player: puzzle.player, key: startKey, pushes: 0 });
  let seen = 0;
  while (queue.size) {
    const node = queue.pop();
    if (far(node.crates) === 0) {
      const pushes = [];
      for (let k = node.key; parents.get(k); k = parents.get(k).key) pushes.unshift(parents.get(k).push);
      return pushes;
    }
    if (++seen > limit) return undefined;
    const region = reach(puzzle, node.player, node.crates);
    for (let c = 0; c < node.crates.length; c++) {
      const at = node.crates[c];
      for (const dir of DIR_NAMES) {
        const to = step(puzzle, at, dir);
        if (!region.has(step(puzzle, at, opposite(dir))) || !open(puzzle, to) || node.crates.includes(to)) continue;
        const crates = [...node.crates];
        crates[c] = to;
        if (plan.has(c) && to !== plan.get(c) && frozen(puzzle, crates, c)) continue;
        // Never through a colour full of the wrong numbers: that costs a point.
        const landed = puzzle.groups.find((g) => g.marks.includes(to));
        if (landed && wrongFill(puzzle, landed, crates)) continue;
        const key = keyOf(crates, reach(puzzle, at, crates));
        if (parents.has(key)) continue;
        parents.set(key, { key: node.key, push: { crate: c, dir } });
        queue.push({ score: far(crates) * 3 + node.pushes + 1, crates, player: at, key, pushes: node.pushes + 1 });
      }
    }
  }
  return null;
}

// Solves from where things are now: the list of pushes { crate, dir } that
// finishes it, or null when no way was found (in time). It tries the ways
// to fill the groups that need the least pushing first, a short look at
// each, then a longer one; the way that worked last time goes first.
export function solve(puzzle, limit = SOLVE_LIMIT) {
  if (solved(puzzle)) return [];
  const far = (plan) => [...plan.entries()].reduce((sum, [c, mark]) => sum + distance(puzzle, puzzle.crates[c], mark), 0);
  const same = (a, b) => a && b && a.size === b.size && [...a].every(([c, m]) => b.get(c) === m);
  const plans = assignments(puzzle)
    .sort((a, b) => (same(b, puzzle.lastPlan) ? 1 : 0) - (same(a, puzzle.lastPlan) ? 1 : 0) || far(a) - far(b))
    .slice(0, 8);
  for (const budget of [1000, limit / 4]) {
    for (const plan of plans) {
      const pushes = solvePlan(puzzle, plan, budget);
      if (pushes) {
        Object.defineProperty(puzzle, 'lastPlan', { value: plan, enumerable: false, writable: true, configurable: true });
        return pushes;
      }
    }
  }
  return null;
}

// The next cell to tap to follow a solution: where to stand for the first
// push, or (standing there) the crate to push. null when there is none.
export function nextTap(puzzle, pushes) {
  if (!pushes || !pushes.length) return null;
  const { crate, dir } = pushes[0];
  const at = puzzle.crates[crate];
  const stand = step(puzzle, at, opposite(dir));
  return stand === puzzle.player ? { cell: at, dir } : { cell: stand, dir: null };
}
