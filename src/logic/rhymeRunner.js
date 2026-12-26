// Rhyme Runner (ages 3-6): a runner on two or three paths. Each wave the
// voice asks "What rhymes with cat?" and names a picture on each path; the
// pictures wait at the far end while they are named, then roll towards the
// runner. The child taps a path to run on it, and whatever picture reaches
// the runner on its path is caught. The rhyme is a point; a miss says why
// the two words rhyme, and that wave comes back once at the end of the round
// (the same word, its pictures on new paths; no point then), so every child
// finishes on a catch.
//
// Time is in seconds from the start of a wave. Phaser-free, so the scene
// and the tests share it. The words come from the literacy pack's
// RHYME_FAMILIES ([[emoji, word], ...] per family), passed in.

export const WAVES = 8;

// lanes: paths; lead: seconds the pictures wait while they are named;
// travel: seconds from the far end to the runner.
export const LEVELS = {
  two: { lanes: 2, lead: 3.2, travel: 5.5 },
  three: { lanes: 3, lead: 3.6, travel: 4.5 },
};

export function getLevel(id) {
  return LEVELS[id] || LEVELS.two;
}

const pickOne = (list, rng) => list[Math.floor(rng() * list.length)];

function shuffled(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// One wave: a target word, its rhyme, and pictures from other families, one
// per path, in a random order. `answer` is the path of the rhyme.
export function makeWave(families, familyIndex, lanes, rng = Math.random) {
  const [target, match] = shuffled(families[familyIndex], rng);
  const others = shuffled(
    families.map((_, i) => i).filter((i) => i !== familyIndex),
    rng,
  ).slice(0, lanes - 1);
  const options = shuffled([match, ...others.map((i) => pickOne(families[i], rng))], rng);
  return { family: familyIndex, target, match, options, answer: options.indexOf(match) };
}

// The round's waves: every wave a different family while there are enough.
export function makeWaves(families, count, lanes, rng = Math.random) {
  const order = [];
  while (order.length < count) order.push(...shuffled(families.map((_, i) => i), rng));
  // Never the same family twice in a row across a reshuffle.
  for (let i = 1; i < count; i++) if (order[i] === order[i - 1] && i + 1 < order.length) [order[i], order[i + 1]] = [order[i + 1], order[i]];
  return order.slice(0, count).map((family) => makeWave(families, family, lanes, rng));
}

export function newRun(levelId, families, rng = Math.random) {
  const level = getLevel(levelId);
  const run = { levelId, level, waves: makeWaves(families, WAVES, level.lanes, rng), index: 0, score: 0, results: [], lane: Math.floor((level.lanes - 1) / 2), finished: false, rng, families };
  startWave(run);
  return run;
}

export const wave = (run) => run.waves[run.index];

function startWave(run) {
  run.time = 0;
  run.phase = 'lead'; // 'lead' (being named), 'roll', 'reached'
  run.caught = null;
}

// Run on another path (any time before the pictures arrive).
export function setLane(run, lane) {
  if (run.finished || run.phase === 'reached') return false;
  const next = Math.max(0, Math.min(run.level.lanes - 1, lane));
  if (next === run.lane) return false;
  run.lane = next;
  return true;
}

// How far the pictures have come: 0 at the far end, 1 at the runner.
export function progress(run) {
  if (run.phase === 'lead') return 0;
  return Math.min(1, Math.max(0, (run.time - run.level.lead) / run.level.travel));
}

// Move time on by dt seconds. Returns what happened:
//   { type: 'roll' }                        the pictures start rolling
//   { type: 'catch', correct, lane, retry } a picture reached the runner
export function advance(run, dt) {
  const events = [];
  if (run.finished || run.phase === 'reached') return events;
  run.time += dt;
  if (run.phase === 'lead' && run.time >= run.level.lead) {
    run.phase = 'roll';
    events.push({ type: 'roll' });
  }
  if (run.phase === 'roll' && run.time >= run.level.lead + run.level.travel) {
    const current = wave(run);
    const correct = run.lane === current.answer;
    run.phase = 'reached';
    run.caught = current.options[run.lane];
    if (correct && !current.retry) run.score += 1;
    run.results.push({ word: current.target[1], correct, retry: Boolean(current.retry) });
    events.push({ type: 'catch', correct, lane: run.lane, retry: Boolean(current.retry) });
  }
  return events;
}

// After a 'catch': on to the next wave (false when the round is over). A
// missed wave comes back once at the end, with its paths shuffled again.
export function nextWave(run) {
  if (run.finished) return false;
  const last = run.results[run.results.length - 1];
  const current = wave(run);
  if (last && !last.correct && !current.retry) {
    // The same question again, its pictures on new paths.
    const options = shuffled(current.options, run.rng);
    run.waves.push({ ...current, options, answer: options.indexOf(current.match), retry: true });
  }
  run.index += 1;
  if (run.index >= run.waves.length) {
    run.finished = true;
    return false;
  }
  startWave(run);
  return true;
}
