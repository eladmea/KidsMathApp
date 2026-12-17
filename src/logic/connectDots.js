// Connect the Dots: dots around a picture's outline, each with a number (or
// a letter). The child taps them in order; a line joins each to the last,
// and when the last joins the first the picture appears.
//   ten (ages 3-4): 1-10.  twenty (5-6): 1-20.
//   skip (7-8): count by 2s, then 5s, then 10s (15 dots each).
//   letters (Word Woods, 5-6): the alphabet in order, split over the pictures.
// The outline comes from the picture itself: a grid of which cells are solid
// (from its transparency), traced around its largest solid part.

export const LEVELS = {
  ten: { kind: 'numbers', pictures: 4, count: 10 },
  twenty: { kind: 'numbers', pictures: 3, count: 20 },
  skip: { kind: 'numbers', pictures: 3, count: 15, steps: [2, 5, 10] },
  letters: { kind: 'letters', pictures: 2 },
};

export function getLevel(levelId) {
  return LEVELS[levelId] || LEVELS.ten;
}

// The labels of picture `index` (0-based) in order: numbers, or letters.
export function dotLabels(level, index, alphabet = []) {
  if (level.kind === 'letters') {
    const size = Math.ceil(alphabet.length / level.pictures);
    return alphabet.slice(index * size, (index + 1) * size);
  }
  const step = level.steps ? level.steps[index % level.steps.length] : 1;
  return Array.from({ length: level.count }, (_, i) => (i + 1) * step);
}

// The count step of picture `index` (1 unless the level skip-counts).
export const stepOf = (level, index) => (level.steps ? level.steps[index % level.steps.length] : 1);

// Every number a level can say, for the voice list.
export function allLabels(level, alphabet = []) {
  return [...new Set(Array.from({ length: level.pictures }, (_, i) => dotLabels(level, i, alphabet)).flat())];
}

// Clockwise on screen (y down), starting west.
const DIRS = [
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
];
const dirOf = (dx, dy) => DIRS.findIndex(([x, y]) => x === dx && y === dy);

// The cells of the largest solid part of `mask` (a w x h list of booleans,
// row by row), as a Set of indexes.
function largestPart(mask, w, h) {
  const seen = new Uint8Array(w * h);
  let best = null;
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || seen[start]) continue;
    const part = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      part.push(i);
      const x = i % w;
      const y = Math.floor(i / w);
      [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ].forEach(([nx, ny]) => {
        const n = ny * w + nx;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && mask[n] && !seen[n]) {
          seen[n] = 1;
          stack.push(n);
        }
      });
    }
    if (!best || part.length > best.length) best = part;
  }
  return new Set(best || []);
}

// The outline of the largest solid part, as [x, y] cells in order, clockwise
// from its top-left cell (Moore neighbour tracing).
export function traceOutline(mask, w, h) {
  const part = largestPart(mask, w, h);
  if (!part.size) return [];
  const solid = (x, y) => x >= 0 && x < w && y >= 0 && y < h && part.has(y * w + x);
  const first = Math.min(...part);
  const start = [first % w, Math.floor(first / w)];
  const outline = [start];
  let current = start;
  // We came in from the west: the cell to the west is empty.
  let back = 0;
  for (let guard = 0; guard < w * h * 4; guard++) {
    let next = null;
    for (let i = 1; i <= 8; i++) {
      const d = (back + i) % 8;
      const cell = [current[0] + DIRS[d][0], current[1] + DIRS[d][1]];
      if (solid(...cell)) {
        next = cell;
        const before = DIRS[(d + 7) % 8];
        const empty = [current[0] + before[0], current[1] + before[1]];
        back = dirOf(empty[0] - next[0], empty[1] - next[1]);
        break;
      }
    }
    if (!next) break; // a single cell
    // Back at the start, about to go round the same way again: done.
    if (next[0] === start[0] && next[1] === start[1]) break;
    outline.push(next);
    current = next;
  }
  return outline;
}

// `count` points spread evenly along a closed outline, starting at its first
// point. Each is { x, y } in the outline's cells.
export function placeDots(outline, count) {
  if (!outline.length) return [];
  const points = [...outline, outline[0]];
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = lengths[lengths.length - 1];
  const dots = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const at = (total * k) / count;
    while (j < lengths.length - 2 && lengths[j + 1] < at) j++;
    const span = lengths[j + 1] - lengths[j] || 1;
    const t = (at - lengths[j]) / span;
    dots.push({ x: points[j][0] + (points[j + 1][0] - points[j][0]) * t, y: points[j][1] + (points[j + 1][1] - points[j][1]) * t });
  }
  return dots;
}

// The closest two dots, for keeping only pictures whose dots are easy to tap.
export function closestPair(dots) {
  let best = Infinity;
  for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) best = Math.min(best, Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y));
  return best;
}
