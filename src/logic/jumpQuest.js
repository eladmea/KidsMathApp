// Jump Quest (ages 5-8): a short side-scrolling course. Run, jump, ride a
// moving platform, collect stars. Every bridge on the way is a number line
// with one stone missing (3, 4, 5, ?, 7 or 30, 40, ?, 60): three numbered
// platforms bob over the water in the gap, and the child jumps onto the one
// that belongs there. The right one becomes the missing stone; a wrong one
// cracks, drops the runner into the water and is gone, so the gap can always
// be crossed. The gap is too wide to jump over, so the number is the move.
//
// Nobody gets stuck: falling sends the runner back to the last flag, a pit
// fallen into twice gets a plank, and a gap fallen into twice stops its
// platforms bobbing.
//
// World units are pixels: x grows to the right, y grows down, the ground's
// top is y = 0. Every floor can be stood on from above and passed through
// from below (kinder than walls). Phaser-free, so the scene and the tests
// share it.

export const GAPS = 4; // number bridges in a course
export const SPEED = 400; // running, pixels a second
export const GRAVITY = 2600;
export const JUMP = 1050; // take-off speed: about 210 px high, 320 px far
export const COYOTE = 0.1; // seconds after leaving an edge a jump still works
export const BUFFER = 0.12; // seconds a jump pressed early is kept
export const PLAYER = { w: 50, h: 84 };
export const DEATH_Y = 360; // below this, the runner has fallen in
export const HELP_AFTER = 2; // falls into one place before it gets easier
export const CRACK = 0.35; // seconds before a wrong platform drops
const STONE = 110; // a number stone on a bridge
const GAP = 420; // the missing stone's gap: too wide to jump over
const PICK_W = 86;
const PICK_SLOT = 16; // between the platforms: they sit in the near part of the gap, all in reach
const PICK_Y = -40; // the numbered platforms' height, give or take the bob
const BOB = { size: 22, period: 2.4 };
const FERRY = { w: 150, period: 3.4 };
const MAX_STEP = 1 / 120;

// Each gap's count: answer = start + 3 * step (three stones show before it,
// one after). Levels list one rule per gap.
const range = (from, to, by = 1) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
export const LEVELS = {
  ones: { gaps: [{ step: 1, starts: range(1, 6) }, { step: 1, starts: range(4, 10) }, { step: 1, starts: range(7, 13) }, { step: 1, starts: range(9, 15) }] },
  tens: { gaps: [{ step: 2, starts: range(2, 20, 2) }, { step: 5, starts: range(5, 40, 5) }, { step: 10, starts: range(10, 50, 10) }, { step: 10, starts: range(2, 9) }] },
};

export function getLevel(id) {
  return LEVELS[id] || LEVELS.ones;
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];
function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// A gap's numbers: what the stones show, the answer, and three choices.
export function makeGap(rule, rng = Math.random) {
  const start = pick(rule.starts, rng);
  const { step } = rule;
  const answer = start + 3 * step;
  const near = step === 1 ? [answer - 1, answer + 1, answer + 2] : [answer + 1, answer - 1, answer + step];
  const wrong = shuffle([...new Set(near)].filter((n) => n > 0 && n !== answer), rng).slice(0, 2);
  return { step, before: [start, start + step, start + 2 * step], after: answer + step, answer, choices: shuffle([answer, ...wrong], rng) };
}

// Every number a level can ask for (for the voice list).
export function allValues(level) {
  return [...new Set(level.gaps.flatMap((rule) => rule.starts.map((s) => s + 3 * rule.step)))].sort((a, b) => a - b);
}

// ---- the course ----
// Floors: { id, kind, x, y, w, ... } with x the left edge and y the top.
//   ground, stone (label), pick (gap, value), plank (help or a solved gap),
//   ferry (moves from x to x + reach and back), ledge (higher, stars on top).
// Pits: { id, x, w, kind: 'pit' | 'ferry' | 'gap', falls }.
// Stars: { id, x, y, got }. Flags: x positions the runner comes back to.
const OBSTACLES = ['pit', 'ferry', 'steps', 'ferry'];

export function buildCourse(level, rng = Math.random) {
  const floors = [];
  const pits = [];
  const stars = [];
  const flags = [];
  const gaps = [];
  let x = 0;
  let id = 0;
  const floor = (props) => floors.push({ id: id++, y: 0, ...props });
  const ground = (w) => {
    floor({ kind: 'ground', x, w });
    x += w;
  };
  const star = (sx, sy) => stars.push({ id: stars.length, x: sx, y: sy, got: false });
  const pit = (w, kind) => {
    pits.push({ id: pits.length, x, w, kind, falls: 0, filled: false });
    x += w;
  };

  flags.push(120);
  ground(560);
  level.gaps.forEach((rule, g) => {
    const kind = OBSTACLES[g % OBSTACLES.length];
    if (kind === 'pit') {
      [0.2, 0.5, 0.8].forEach((k, i) => star(x + 200 * k, -110 - (i === 1 ? 60 : 0)));
      pit(200, 'pit');
    } else if (kind === 'ferry') {
      const w = 470;
      floor({ kind: 'ferry', x: x + 6, w: FERRY.w, reach: w - FERRY.w - 12, period: FERRY.period });
      [0.3, 0.5, 0.7].forEach((k) => star(x + w * k, -120));
      pit(w, 'ferry');
    } else {
      floor({ kind: 'ledge', x: x + 40, w: 160, y: -120 });
      floor({ kind: 'ledge', x: x + 260, w: 160, y: -220 });
      star(x + 120, -190);
      star(x + 340, -290);
      star(x + 400, -290);
      ground(520);
      [0.5].forEach((k) => star(x + 200 * k, -150));
      pit(200, 'pit');
    }
    ground(360);
    // The bridge: three stones, the gap, one stone, then ground.
    const numbers = makeGap(rule, rng);
    flags.push(x + 40);
    numbers.before.forEach((label) => {
      floor({ kind: 'stone', x, w: STONE, label });
      x += STONE;
    });
    const gap = { index: g, ...numbers, x, w: GAP, solved: false, tries: 0, calm: false, firstTry: null };
    gaps.push(gap);
    numbers.choices.forEach((value, i) => {
      floor({ kind: 'pick', gap: g, value, x: x + PICK_SLOT + i * (PICK_W + PICK_SLOT), w: PICK_W, y: PICK_Y, phase: i * 0.33 });
    });
    pits.push({ id: pits.length, x, w: GAP, kind: 'gap', gap: g, falls: 0, filled: false });
    x += GAP;
    floor({ kind: 'stone', x, w: STONE, label: numbers.after });
    x += STONE;
    flags.push(x + 60);
    ground(320);
  });
  const end = x + 260;
  ground(620);
  return { floors, pits, stars, flags, gaps, end, length: x };
}

export function newQuest(levelId, rng = Math.random) {
  const level = getLevel(levelId);
  const course = buildCourse(level, rng);
  const quest = {
    levelId,
    level,
    course,
    time: 0,
    flag: 0,
    score: 0,
    stars: 0,
    falls: 0,
    finished: false,
    player: null,
    jumpHeld: false,
  };
  respawn(quest);
  return quest;
}

// Back to the last flag, standing still.
export function respawn(quest) {
  quest.player = { x: quest.course.flags[quest.flag], y: 0, vx: 0, vy: 0, on: null, coyote: 0, buffer: 0, fallen: false, sinking: false, facing: 1 };
  return quest.player;
}

// Where a floor is at time `time` (ferries slide, number platforms bob).
export function floorAt(floor, time, gaps = null) {
  if (floor.kind === 'ferry') {
    const k = (1 - Math.cos((time / floor.period) * Math.PI * 2)) / 2;
    return { x: floor.x + floor.reach * k, y: floor.y };
  }
  if (floor.kind === 'pick') {
    const calm = gaps && gaps[floor.gap] && gaps[floor.gap].calm;
    const bob = calm ? 0 : Math.sin((time / BOB.period + floor.phase) * Math.PI * 2) * BOB.size;
    return { x: floor.x, y: floor.y + bob };
  }
  return { x: floor.x, y: floor.y };
}

// The next unsolved gap ahead of (or under) the runner.
export function nextGap(quest) {
  return quest.course.gaps.find((g) => !g.solved) || null;
}

// Move time on by dt seconds with the buttons held in `keys`
// ({ left, right, jump }). Returns what happened, in order:
//   { type: 'jump' }
//   { type: 'land', floor }
//   { type: 'star', star, count }
//   { type: 'flag', index }
//   { type: 'right', gap, value }      landed on the missing number
//   { type: 'wrong', gap, value }      landed on another: it cracks
//   { type: 'drop', floor }            a cracked platform falls away
//   { type: 'fall', pit }              into a pit or the water: back to the flag
//   { type: 'help', pit }              that pit now has a plank
//   { type: 'calm', gap }              that gap's platforms stop bobbing
//   { type: 'finished', score }
export function step(quest, keys, dt) {
  const events = [];
  let left = dt;
  const pressed = keys.jump && !quest.jumpHeld;
  quest.jumpHeld = Boolean(keys.jump);
  if (pressed) quest.player.buffer = BUFFER;
  while (left > 1e-9 && !quest.finished && !quest.player.fallen) {
    const d = Math.min(MAX_STEP, left);
    tick(quest, keys, d, events);
    left -= d;
  }
  return events;
}

function tick(quest, keys, dt, events) {
  const { course } = quest;
  const p = quest.player;
  const before = quest.time;
  quest.time += dt;
  const now = quest.time;

  // Cracked platforms drop away.
  course.floors.forEach((f) => {
    if (f.crackAt !== undefined && !f.gone && now >= f.crackAt) {
      f.gone = true;
      // Whoever stood on it goes down into the water, not onto the next one.
      if (p.on === f.id) {
        p.on = null;
        p.sinking = true;
      }
      events.push({ type: 'drop', floor: f });
    }
  });

  // Ride the floor underfoot.
  if (p.on !== null) {
    const f = course.floors[p.on];
    const was = floorAt(f, before, course.gaps);
    const is = floorAt(f, now, course.gaps);
    p.x += is.x - was.x;
    p.y = is.y;
  }

  const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  p.vx = dir * SPEED;
  if (dir) p.facing = dir;
  p.buffer = Math.max(0, p.buffer - dt);
  p.coyote = p.on !== null ? COYOTE : Math.max(0, p.coyote - dt);
  if (p.buffer > 0 && p.coyote > 0 && !p.sinking) {
    p.vy = -JUMP;
    p.on = null;
    p.coyote = 0;
    p.buffer = 0;
    events.push({ type: 'jump' });
  }

  const oldY = p.y;
  p.x = Math.max(PLAYER.w / 2, p.x + p.vx * dt);
  if (p.on !== null) {
    // Walked off the edge?
    const f = course.floors[p.on];
    const at = floorAt(f, now, course.gaps);
    if (f.gone || p.x + PLAYER.w / 2 < at.x || p.x - PLAYER.w / 2 > at.x + f.w) p.on = null;
  }
  if (p.on === null) {
    p.vy += GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.vy >= 0 && !p.sinking) {
      // Land on the highest floor crossed from above.
      let best = null;
      course.floors.forEach((f) => {
        if (f.gone) return;
        const was = floorAt(f, before, course.gaps);
        const at = floorAt(f, now, course.gaps);
        if (p.x + PLAYER.w / 2 < at.x || p.x - PLAYER.w / 2 > at.x + f.w) return;
        if (oldY <= was.y + 1 && p.y >= at.y && (!best || at.y < best.y)) best = { f, y: at.y };
      });
      if (best) {
        p.y = best.y;
        p.vy = 0;
        p.on = best.f.id;
        events.push({ type: 'land', floor: best.f });
        landedOn(quest, best.f, events);
      }
    }
  }

  // Stars, flags, the end.
  course.stars.forEach((s) => {
    if (s.got) return;
    if (Math.abs(s.x - p.x) < 44 && s.y > p.y - PLAYER.h - 30 && s.y < p.y + 20) {
      s.got = true;
      quest.stars += 1;
      events.push({ type: 'star', star: s, count: quest.stars });
    }
  });
  while (quest.flag + 1 < course.flags.length && p.x >= course.flags[quest.flag + 1] && p.on !== null) {
    quest.flag += 1;
    events.push({ type: 'flag', index: quest.flag });
  }
  if (p.y > DEATH_Y) fall(quest, events);
  else if (p.x >= course.end && p.on !== null) {
    quest.finished = true;
    events.push({ type: 'finished', score: quest.score });
  }
}

function landedOn(quest, f, events) {
  if (f.kind !== 'pick' || f.crackAt !== undefined) return;
  const gap = quest.course.gaps[f.gap];
  if (gap.solved) return;
  if (f.value === gap.answer) {
    gap.solved = true;
    gap.firstTry = gap.tries === 0;
    if (gap.firstTry) quest.score += 1;
    // The platforms go; the missing stone fills the gap.
    quest.course.floors.forEach((o) => {
      if (o.kind === 'pick' && o.gap === gap.index) o.gone = true;
    });
    const stone = { id: quest.course.floors.length, kind: 'plank', x: gap.x, w: gap.w, y: 0, label: gap.answer, gap: gap.index };
    quest.course.floors.push(stone);
    quest.course.pits.find((p) => p.kind === 'gap' && p.gap === gap.index).filled = true;
    quest.player.on = null; // drops onto the new stone
    events.push({ type: 'right', gap, value: f.value });
  } else {
    gap.tries += 1;
    f.crackAt = quest.time + CRACK;
    events.push({ type: 'wrong', gap, value: f.value });
  }
}

function fall(quest, events) {
  const p = quest.player;
  p.fallen = true;
  quest.falls += 1;
  const pit = quest.course.pits.find((q) => p.x >= q.x - PLAYER.w && p.x <= q.x + q.w + PLAYER.w) || null;
  events.push({ type: 'fall', pit });
  if (!pit) return;
  pit.falls += 1;
  if (pit.kind === 'gap') {
    const gap = quest.course.gaps[pit.gap];
    if (pit.falls >= HELP_AFTER && !gap.calm) {
      gap.calm = true;
      events.push({ type: 'calm', gap });
    }
  } else if (pit.falls >= HELP_AFTER && !pit.filled) {
    pit.filled = true;
    quest.course.floors.push({ id: quest.course.floors.length, kind: 'plank', x: pit.x, w: pit.w, y: 0 });
    events.push({ type: 'help', pit });
  }
}

// What a walkthrough (or a hint) needs: the next gap's platforms, now.
export function picksNow(quest, gapIndex) {
  return quest.course.floors
    .filter((f) => f.kind === 'pick' && f.gap === gapIndex && !f.gone)
    .map((f) => {
      const at = floorAt(f, quest.time, quest.course.gaps);
      return { value: f.value, x: at.x, y: at.y, w: f.w, cracked: f.crackAt !== undefined };
    });
}
