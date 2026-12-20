// Beat Runner (ages 5-10): a one-button rhythm runner. The runner runs over
// numbered marks, one mark on each beat; cacti stand on the marks of the
// skip count (2, 4, 6... or 1½, 3, 4½...). Tap to jump over them, and the
// voice counts each one cleared. The count is the move: in a night part
// the cacti are hidden and only the numbers on the ground show, so the child
// jumps on the numbers of the count. A round is three parts, each starting
// at a checkpoint: bumping into a cactus runs that part again (and after two
// bumps the night lifts), so nobody gets stuck.
//
// Time is in seconds from the start of a part; mark k passes the runner at
// k * beat. A jump keeps the runner up for AIR beats; a cactus is cleared
// when the runner is up from SAFE beats before it until SAFE beats after.
// Phaser-free, so the scene and the tests share it.

export const PARTS = 3;
export const POINTS = 2;
export const TOTAL = PARTS * POINTS;
export const CACTI = 6; // cacti in a part
export const AIR = 0.9; // beats in the air
export const SAFE = 0.1; // beats of margin on each side of a cactus
export const LIFT_AFTER = 2; // bumps before a night part shows its cacti
const TAIL = 2; // marks after the last cactus before the part ends

// unit: the number on each mark is mark * unit (1, or ½ for halves).
// beat: seconds per mark. parts: [count, night] each; a count of 0 is
// filled from `counts` when the round starts (the first count picked is
// used for 'a' parts, the second for 'b' parts).
export const LEVELS = {
  twos: { unit: 1, beat: 0.6, counts: [2, 5], parts: [['a', false], ['a', true], ['b', false]] },
  steps: { unit: 1, beat: 0.5, counts: [3, 4, 5], parts: [['a', false], ['a', true], ['b', true]] },
  halves: { unit: 0.5, beat: 0.45, counts: [1.5, 2.5], parts: [['a', false], ['a', true], ['b', true]] },
};

export function getLevel(id) {
  return LEVELS[id] || LEVELS.twos;
}

// The counts a round uses: 'a' and 'b'. Two-count levels keep their order
// (2s before 5s); others pick two different counts.
export function pickCounts(level, rng = Math.random) {
  if (level.counts.length === 2) return { a: level.counts[0], b: level.counts[1] };
  const a = level.counts[Math.floor(rng() * level.counts.length)];
  const others = level.counts.filter((c) => c !== a);
  return { a, b: others[Math.floor(rng() * others.length)] };
}

export function newRun(levelId, rng = Math.random) {
  const level = getLevel(levelId);
  const counts = pickCounts(level, rng);
  const parts = level.parts.map(([which, night]) => {
    const by = counts[which];
    const every = Math.round(by / level.unit);
    const cacti = Array.from({ length: CACTI }, (_, i) => (i + 1) * every);
    return { by, every, night, cacti, end: cacti[CACTI - 1] + TAIL };
  });
  const run = { levelId, level, parts, index: 0, score: 0, results: [], finished: false };
  startPart(run, true);
  return run;
}

// Start (or start again, after a bump) the current part at its checkpoint.
export function startPart(run, fresh = false) {
  const prev = run.part;
  run.part = {
    ...run.parts[run.index],
    time: 0,
    air: null,
    next: 0, // index of the next cactus to reach
    cleared: [],
    bumps: fresh || !prev ? 0 : prev.bumps,
    extra: fresh || !prev ? 0 : prev.extra,
    fallen: false,
    done: false,
  };
  run.part.lifted = run.part.night && run.part.bumps >= LIFT_AFTER;
  return run.part;
}

export const current = (run) => run.part;
export const beat = (run) => run.level.beat;

// The number on a mark: 3 -> 3, or 3 halves -> 1.5.
export const label = (run, mark) => mark * run.level.unit;

// Can the cacti be seen in this part?
export const cactiShown = (part) => !part.night || part.lifted;

// When a jump for the next cactus must start (seconds, from-to).
export function jumpWindow(run) {
  const part = run.part;
  const mark = part.cacti[part.next];
  if (mark === undefined) return null;
  const b = beat(run);
  return { mark, from: (mark - AIR + SAFE) * b, to: (mark - SAFE) * b };
}

export const onGround = (run) => !run.part.air;

// Tap: jump if on the ground.
export function jump(run) {
  const part = run.part;
  if (part.fallen || part.done || run.finished || part.air) return false;
  part.air = { from: part.time, to: part.time + AIR * beat(run), over: false };
  return true;
}

// Move time on by dt seconds. Returns what happened, in order:
//   { type: 'clear', mark, value }   jumped over a cactus
//   { type: 'bump', mark }           ran into one: the part stops
//   { type: 'extra' }                landed from a jump over no cactus
//   { type: 'land' }                 landed
//   { type: 'part', points }         reached the end of the part
//   { type: 'finished', score }      that was the last part
export function advance(run, dt) {
  const part = run.part;
  const events = [];
  if (part.fallen || part.done || run.finished) return events;
  const b = beat(run);
  const now = part.time + dt;
  // Cacti reached by now, then a landing, in time order.
  while (part.next < part.cacti.length && part.cacti[part.next] * b <= now) {
    const mark = part.cacti[part.next];
    if (part.air && part.air.to < mark * b) land(part, events);
    const at = mark * b;
    const up = part.air && part.air.from <= at - SAFE * b && part.air.to >= at + SAFE * b;
    if (!up) {
      part.time = at;
      part.fallen = true;
      part.bumps += 1;
      events.push({ type: 'bump', mark });
      return events;
    }
    part.air.over = true;
    part.cleared.push(mark);
    part.next += 1;
    events.push({ type: 'clear', mark, value: label(run, mark) });
  }
  part.time = now;
  if (part.air && part.air.to <= now) land(part, events);
  if (now >= part.end * b) {
    part.done = true;
    const points = part.bumps === 0 && part.extra === 0 ? POINTS : 1;
    run.score += points;
    run.results.push({ by: part.by, night: part.night, points, bumps: part.bumps, extra: part.extra });
    events.push({ type: 'part', points });
    if (run.index === run.parts.length - 1) {
      run.finished = true;
      events.push({ type: 'finished', score: run.score });
    }
  }
  return events;
}

function land(part, events) {
  if (!part.air.over) {
    part.extra += 1;
    events.push({ type: 'extra' });
  }
  part.air = null;
  events.push({ type: 'land' });
}

// After a 'part' event: on to the next part (false when the round is over).
export function nextPart(run) {
  if (run.finished) return false;
  run.index += 1;
  startPart(run, true);
  return true;
}

// After a 'bump': back to the checkpoint.
export const retry = (run) => startPart(run);

// The runner's height (0 on the ground, 1 at the top of a jump).
export function height(run) {
  const air = run.part.air;
  if (!air) return 0;
  const k = Math.min(1, Math.max(0, (run.part.time - air.from) / (air.to - air.from)));
  return 4 * k * (1 - k);
}

// How a number is shown: 3 -> '3', 1.5 -> '1½', 0.5 -> '½'.
export function numberText(value) {
  const whole = Math.floor(value);
  if (value === whole) return String(value);
  return whole ? `${whole}½` : '½';
}

// Every number a level can say out loud (for the voice list).
export function allValues(level) {
  const values = new Set();
  level.counts.forEach((by) => {
    for (let i = 1; i <= CACTI; i++) values.add(by * i);
  });
  return [...values].sort((x, y) => x - y);
}
