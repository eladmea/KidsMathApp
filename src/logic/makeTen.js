// Make 10 (ages 5-8): numbers drop into a jar of 5 columns. A number that
// lands touching another number that makes 10 with it (3 next to 7) pops
// together with it, and whatever was on top falls down, which can make more
// pairs (a chain). The adding is the move: the child looks for each number's
// partner and drops it there. Ages 5-6 make 10 (1-9); ages 7-8 make 20
// (1-19), then 100 from fives (5, 10 ... 95).
//
// The jar is a list of columns, each a list of numbers from the bottom up.
// A round ends when `goal` pairs have popped, when the `drops` run out, or
// when the jar is full.

export const COLUMNS = 5;
export const ROWS = 5;

const range = (from, to, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

export const LEVELS = {
  ten: { target: 10, numbers: range(1, 9), goal: 6, drops: 18, start: 4 },
  twenty: { target: 20, numbers: range(1, 19), goal: 6, drops: 18, start: 4 },
  hundred: { target: 100, numbers: range(5, 95, 5), goal: 6, drops: 18, start: 4 },
};

export function getLevel(levelId) {
  return LEVELS[levelId] || LEVELS.ten;
}

// Every pair a + b = target the level can make (each order once), for the
// spoken "3 and 7 make 10!".
export function allPairs(level) {
  return level.numbers.map((a) => ({ a, b: level.target - a })).filter(({ b }) => level.numbers.includes(b));
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

// A new jar: `level.start` numbers on the bottom row, no two side by side
// that already make the target.
export function newJar(level, rng = Math.random) {
  const jar = Array.from({ length: COLUMNS }, () => []);
  const columns = [];
  while (columns.length < Math.min(level.start, COLUMNS)) {
    const column = Math.floor(rng() * COLUMNS);
    if (!columns.includes(column)) columns.push(column);
  }
  columns.sort((a, b) => a - b);
  columns.forEach((column) => {
    const left = column > 0 ? jar[column - 1][0] : undefined;
    const options = level.numbers.filter((n) => left === undefined || n + left !== level.target);
    jar[column].push(pick(options, rng));
  });
  return jar;
}

export const copyJar = (jar) => jar.map((column) => [...column]);
export const isFull = (jar) => jar.every((column) => column.length >= ROWS);
export const canDrop = (jar, column) => column >= 0 && column < COLUMNS && jar[column].length < ROWS;

// The neighbours a number at (column, row) touches, the one below first.
function neighbours(jar, column, row) {
  return [
    [column, row - 1],
    [column - 1, row],
    [column + 1, row],
    [column, row + 1],
  ].filter(([c, r]) => c >= 0 && c < COLUMNS && r >= 0 && r < jar[c].length);
}

// Its partner next to (column, row), or null.
function partnerOf(jar, column, row, target) {
  const value = jar[column][row];
  const found = neighbours(jar, column, row).find(([c, r]) => jar[c][r] + value === target);
  return found ? { column: found[0], row: found[1] } : null;
}

// Drops `value` into `column`. Returns null when that column is full, or
//   { jar, landed: { column, row }, pops: [{ a, b }] }
// `pops` lists each pair that popped, in order: a and b are
// { column, row, value } as they were just before popping (a is the number
// that moved last). The rest fall down after each pop, and any number that
// fell may pop next (a chain).
export function drop(jar, column, value, target) {
  if (!canDrop(jar, column)) return null;
  let next = copyJar(jar);
  next[column].push(value);
  const landed = { column, row: next[column].length - 1 };
  const pops = [];
  let moved = [landed];
  while (moved.length) {
    let popped = null;
    for (const cell of moved) {
      if (cell.row >= next[cell.column].length) continue;
      const partner = partnerOf(next, cell.column, cell.row, target);
      if (partner) {
        popped = { a: { ...cell, value: next[cell.column][cell.row] }, b: { ...partner, value: next[partner.column][partner.row] } };
        break;
      }
    }
    if (!popped) break;
    pops.push(popped);
    // Take out the higher one first, so the other's row stays right.
    const [first, second] = [popped.a, popped.b].sort((x, y) => (x.column === y.column ? y.row - x.row : 0));
    next[first.column].splice(first.row, 1);
    next[second.column].splice(second.row, 1);
    // Everything that was above a popped number has fallen one row.
    moved = [];
    [popped.a, popped.b].forEach(({ column: c, row }) => {
      for (let r = row; r < next[c].length; r++) if (!moved.some((m) => m.column === c && m.row === r)) moved.push({ column: c, row: r });
    });
    next = next.map((col) => [...col]);
  }
  return { jar: next, landed, pops };
}

// The columns where `value` would pop straight away (for a hint).
export function popColumns(jar, value, target) {
  return range(0, COLUMNS - 1).filter((column) => {
    const result = drop(jar, column, value, target);
    return result && result.pops.length > 0;
  });
}

// The next number to drop: most of the time the partner of a number it
// could land next to, so there is nearly always a pair to make; otherwise
// any number of the level.
export function nextNumber(jar, level, rng = Math.random) {
  const partners = [];
  range(0, COLUMNS - 1).forEach((column) => {
    if (!canDrop(jar, column)) return;
    const row = jar[column].length;
    const touching = [];
    if (row > 0) touching.push(jar[column][row - 1]);
    if (column > 0 && jar[column - 1].length > row) touching.push(jar[column - 1][row]);
    if (column < COLUMNS - 1 && jar[column + 1].length > row) touching.push(jar[column + 1][row]);
    touching.forEach((n) => {
      const partner = level.target - n;
      if (level.numbers.includes(partner)) partners.push(partner);
    });
  });
  if (partners.length && rng() < 0.75) return pick(partners, rng);
  return pick(level.numbers, rng);
}
