// Fling Fort (ages 5-10): pull back the sling, aim and let go to knock a
// block off a little fort. The fort is a staircase of four towers, and the
// block on top of each carries a number; a question (3 + 4, 6 × 7) says
// which one to knock off. The first numbered block the stone touches is the
// answer given: the right one bursts, a wrong one shows its number was not
// it and is blank on the next try. The physics (the stone flying, blocks
// tumbling) is the scene's Matter world; this file has the rules and the
// aiming sums, so the tests cover them.
//
// Aiming is the estimation: the young ones see the stone's whole path, the
// 7-8s only its start plus the angle and power as numbers, the 9-10s only
// the numbers. A miss says "too short" or "too far"; after two misses on one
// question the whole path shows, so nobody gets stuck on aiming.
//
// Units match the scene's Matter world stepped at 60 Hz: positions in
// pixels, velocities in pixels a step, gravity GRAVITY pixels a step².

export const SHOTS = 6; // questions in a round
export const HELP_AFTER = 2; // misses before the whole path shows
export const MAX_PULL = 170; // pixels the sling stretches
export const MIN_PULL = 24; // shorter pulls don't shoot
export const POWER = 0.125; // launch speed (pixels a step) per pixel pulled
export const GRAVITY = 1000 / 3600; // Matter's gravity 1 (scale 0.001) at 60 Hz: 1000 px/s²
export const SLING = { x: 230, y: 470 };
export const GROUND_Y = 600; // the top of the ground the fort stands on
export const BLOCK = 70;
export const BALL_R = 22;

// guide: how much of the path shows (1 all, 0 none). numbers: show the
// angle and power. generator: the curriculum question it asks.
export const LEVELS = {
  add: { generator: 'add-10', guide: 1, numbers: false },
  times: { generator: 'mult-2-5-10', guide: 0.4, numbers: true },
  big: { generator: 'mult-12', guide: 0, numbers: true },
};

export function getLevel(id) {
  return LEVELS[id] || LEVELS.add;
}

// The fort: towers 1, 2, 3 and 4 blocks high side by side; the top block of
// each is a slot for a number. Positions are block centres.
export const TOWERS = [
  { x: 880, height: 1 },
  { x: 960, height: 2 },
  { x: 1040, height: 3 },
  { x: 1120, height: 4 },
];
export function fortBlocks(slots) {
  const blocks = [];
  TOWERS.forEach((tower, t) => {
    for (let row = 0; row < tower.height; row++) {
      const top = row === tower.height - 1;
      blocks.push({ x: tower.x, y: GROUND_Y - BLOCK / 2 - row * (BLOCK + 1), tower: t, value: top ? slots[t] : null });
    }
  });
  return blocks;
}

// A round from questions ({ answer, choices, prompt, speech }): each keeps
// four choices, which go on the four towers.
export function newRound(levelId, questions, rng = Math.random) {
  const level = getLevel(levelId);
  const shots = questions.slice(0, SHOTS).map((q) => {
    const choices = fourChoices(q.answer, q.choices, rng);
    return { ...q, choices, slots: choices, tries: 0, misses: 0, blank: [], done: false, firstTry: null };
  });
  return { levelId, level, shots, index: 0, score: 0, finished: false };
}

function fourChoices(answer, choices, rng) {
  const others = [...new Set(choices.filter((c) => c !== answer))];
  let n = 1;
  while (others.length < 3) {
    // Not enough choices given: fill in near numbers.
    [answer + n, answer - n].forEach((v) => v >= 0 && !others.includes(v) && others.length < 3 && others.push(v));
    n += 1;
  }
  const four = [answer, ...others.slice(0, 3)];
  for (let i = four.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [four[i], four[j]] = [four[j], four[i]];
  }
  return four;
}

export const current = (round) => round.shots[round.index];

// The numbers on the fort now (a wrong one tried is blank: null).
export function slotsNow(shot) {
  return shot.slots.map((v) => (shot.blank.includes(v) ? null : v));
}

// ---- aiming ----
// `pull` is where the stone is dragged to, relative to the sling. The
// stone flies the other way.
export function clampPull(dx, dy) {
  const length = Math.hypot(dx, dy);
  if (length <= MAX_PULL) return { dx, dy, length };
  const k = MAX_PULL / length;
  return { dx: dx * k, dy: dy * k, length: MAX_PULL };
}

export function launch(pull) {
  const { dx, dy } = clampPull(pull.dx, pull.dy);
  return { vx: -dx * POWER, vy: -dy * POWER };
}

// What the older children read: the angle above the ground in degrees and
// the power from 1 to 10.
export function aimNumbers(pull) {
  const { dx, dy, length } = clampPull(pull.dx, pull.dy);
  const angle = Math.round((Math.atan2(dy, -dx) * 180) / Math.PI);
  return { angle, power: Math.max(1, Math.round((length / MAX_PULL) * 10)) };
}

// Where the stone will be, step by step (as Matter moves it with no air).
export function path(pull, steps = 200) {
  const v = launch(pull);
  const points = [];
  let x = SLING.x + clampPull(pull.dx, pull.dy).dx;
  let y = SLING.y + clampPull(pull.dx, pull.dy).dy;
  let { vx, vy } = v;
  for (let i = 0; i < steps; i++) {
    vy += GRAVITY;
    x += vx;
    y += vy;
    points.push({ x, y });
    if (y > GROUND_Y + 40 || x > 1500) break;
  }
  return points;
}

// The path dots to draw: all of it, the start of it, or none.
export function guideLength(round, shot = current(round)) {
  if (shot.misses + shot.tries >= HELP_AFTER) return 1;
  return round.level.guide;
}

// A pull that sends the stone through (x, y): the lowest-power one at a
// steady angle, found by trying. For hints and walkthroughs.
export function aimAt(x, y) {
  let best = null;
  for (let angle = 20; angle <= 70; angle += 1) {
    for (let length = MIN_PULL; length <= MAX_PULL; length += 2) {
      const a = (angle * Math.PI) / 180;
      const pull = { dx: -Math.cos(a) * length, dy: Math.sin(a) * length };
      const points = path(pull);
      const near = points.reduce((m, p, i) => (i ? Math.min(m, segmentDistance(points[i - 1], p, x, y)) : m), Infinity);
      if (near < 8 && (!best || length < best.length)) best = { ...pull, length };
    }
    if (best) return { dx: best.dx, dy: best.dy };
  }
  return null;
}

function segmentDistance(a, b, x, y) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + k * dx - x, a.y + k * dy - y);
}

// ---- a shot's outcome ----
// hit: the value on the first numbered block the stone touched (null for
// none). far: how far right the stone got. Returns
//   { result: 'right' | 'wrong' | 'short' | 'long', value }.
export function shoot(round, hit, far = 0) {
  const shot = current(round);
  if (hit !== null && hit !== undefined) {
    if (hit === shot.answer) {
      shot.done = true;
      shot.firstTry = shot.tries === 0 && shot.misses === 0;
      if (shot.firstTry) round.score += 1;
      return { result: 'right', value: hit };
    }
    shot.tries += 1;
    if (!shot.blank.includes(hit)) shot.blank.push(hit);
    return { result: 'wrong', value: hit };
  }
  shot.misses += 1;
  // Short of the slot with the answer, or past (or over) it.
  const target = TOWERS[shot.slots.indexOf(shot.answer)];
  return { result: far < target.x - BLOCK / 2 ? 'short' : 'long', value: null };
}

// After a right shot: the next question (false when the round is over).
export function next(round) {
  if (round.index >= round.shots.length - 1) {
    round.finished = true;
    return false;
  }
  round.index += 1;
  return true;
}

// Where the answer's block sits (for hints and walkthroughs).
export function answerBlock(shot) {
  const t = shot.slots.indexOf(shot.answer);
  const tower = TOWERS[t];
  return { x: tower.x, y: GROUND_Y - BLOCK / 2 - (tower.height - 1) * (BLOCK + 1) };
}
