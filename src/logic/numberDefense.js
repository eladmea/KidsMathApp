// Number Defense (ages 7-10): friendly bugs march along a path to the
// castle, each carrying a number. The child builds towers on stones beside
// the path. A "×3" tower can only stop a bug whose number is in the 3 times
// table (15 = 3 × 5). The times tables are the move: before each wave the
// child sees the numbers coming and picks which towers to build where.
// (Intrinsic integration, as in Habgood and Ainsworth's Zombie Division.)
//
// For children who love games, still with the tables as the move:
// - upgrades: a ×2 tower becomes ×4. It stops fewer numbers (only the 4 times
//   table, all of which are also in the 2s) but hits twice as hard and
//   reloads faster: knowing 4 = 2 × 2 decides whether it is worth it;
// - a boss bug at the end of the last wave whose number is in two tables
//   (30: the 2s and the 5s) and needs a hit from each of two different towers;
// - castle hearts: a bug that gets through costs one (the boss three); at 0
//   the castle falls and the round ends;
// - three maps, each opened by winning the one before with the castle
//   standing, and up to 3 stars a map for hearts kept.
//
// This file is the whole game without pictures, so the tests cover it.

// ---- maps: a path from off the left edge to the castle, and stones ----
export const MAPS = [
  {
    path: [
      { x: -200, y: 290 },
      { x: 300, y: 290 },
      { x: 300, y: 600 },
      { x: 640, y: 600 },
      { x: 640, y: 320 },
      { x: 980, y: 320 },
      { x: 980, y: 600 },
      { x: 1170, y: 600 },
    ],
    pads: [
      { x: 160, y: 430 },
      { x: 470, y: 455 },
      { x: 640, y: 215 },
      { x: 810, y: 455 },
      { x: 1120, y: 450 },
      { x: 160, y: 660 },
    ],
    speed: 1,
  },
  {
    path: [
      { x: -200, y: 300 },
      { x: 1040, y: 300 },
      { x: 1040, y: 470 },
      { x: 220, y: 470 },
      { x: 220, y: 640 },
      { x: 1170, y: 640 },
    ],
    pads: [
      { x: 420, y: 385 },
      { x: 820, y: 385 },
      { x: 1150, y: 390 },
      { x: 460, y: 555 },
      { x: 860, y: 555 },
      { x: 100, y: 560 },
    ],
    speed: 1.1,
  },
  {
    path: [
      { x: -200, y: 330 },
      { x: 260, y: 330 },
      { x: 520, y: 640 },
      { x: 780, y: 330 },
      { x: 1040, y: 640 },
      { x: 1170, y: 640 },
    ],
    pads: [
      { x: 260, y: 520 },
      { x: 520, y: 420 },
      { x: 780, y: 520 },
      { x: 1040, y: 420 },
      { x: 650, y: 250 },
    ],
    speed: 1.2,
  },
];

export const TOWER = { range: 175, reload: 1.1, strongReload: 0.7, cost: 3, change: 1, upgrade: 4 };
export const START_COINS = 6;
export const SPAWN_EVERY = 1.5;
export const HEARTS = 10;
export const BOSS_DAMAGE = 3;

// Each level: the tower kinds (times tables), and its waves. A wave's
// `focus` is the tables its numbers come from; the last `shield` bugs need
// two hits; `boss` puts a boss bug last. 24 bugs a round (Results has a
// spoken score for 24).
export const LEVELS = {
  twoFive: {
    factors: [2, 5, 10],
    waves: [
      { focus: [2], size: 6, speed: 105, shield: 0 },
      { focus: [5], size: 8, speed: 115, shield: 0 },
      { focus: [2, 5, 10], size: 10, speed: 125, shield: 3, boss: true },
    ],
  },
  tables: {
    factors: [3, 4, 7, 9],
    waves: [
      { focus: [3, 4], size: 6, speed: 110, shield: 0 },
      { focus: [7, 9], size: 8, speed: 120, shield: 2 },
      { focus: [3, 4, 7, 9], size: 10, speed: 130, shield: 3, boss: true },
    ],
  },
};

export function getLevel(levelId) {
  return LEVELS[levelId] || LEVELS.twoFive;
}

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// The numbers in a times table that a bug can carry: 1× to 10× for the 2s,
// 5s and 10s (2, 4 ... 20), 2× to 10× for the bigger tables.
export function tableNumbers(factor) {
  return range(factor <= 2 || factor === 5 || factor === 10 ? 1 : 2, 10).map((k) => factor * k);
}

export const stops = (factor, number) => number % factor === 0;

// The tower an upgrade makes: ×2 → ×4, ×3 → ×6 ...
export const upgradeOf = (factor) => factor * 2;

// Which tower kinds would stop `number`.
export const factorsFor = (level, number) => level.factors.filter((f) => stops(f, number));

const levelNumbers = (level) => [...new Set(level.factors.flatMap(tableNumbers))].sort((a, b) => a - b);

// Every (number, factor) pair a level can show: the lines "15 is 3 times 5!".
export function allFacts(level) {
  return levelNumbers(level).flatMap((number) => factorsFor(level, number).map((a) => ({ number, a, b: number / a })));
}

// Boss numbers: in the tables of at least two different towers (30: 2s, 5s).
export const bossNumbers = (level) => levelNumbers(level).filter((n) => factorsFor(level, n).length >= 2);

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

// The numbers of one wave, in marching order: from the focus tables, with
// every focus table at least once, and a boss number last if it has one.
export function waveNumbers(level, wave, rng = Math.random) {
  const size = wave.boss ? wave.size - 1 : wave.size;
  const numbers = [];
  wave.focus.forEach((factor) => numbers.push(pick(tableNumbers(factor), rng)));
  while (numbers.length < size) numbers.push(pick(tableNumbers(pick(wave.focus, rng)), rng));
  for (let i = numbers.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
  }
  if (wave.boss) numbers.push(pick(bossNumbers(level), rng));
  return numbers;
}

// ---- paths ----
export function makePath(points) {
  const segments = points.slice(1).map((to, i) => {
    const from = points[i];
    return { from, to, length: Math.hypot(to.x - from.x, to.y - from.y) };
  });
  return { points, segments, length: segments.reduce((sum, s) => sum + s.length, 0) };
}

// The point `distance` along the path (clamped to its ends).
export function pointAt(path, distance) {
  let left = Math.max(0, Math.min(path.length, distance));
  for (const s of path.segments) {
    if (left <= s.length) {
      const k = s.length ? left / s.length : 0;
      return { x: s.from.x + (s.to.x - s.from.x) * k, y: s.from.y + (s.to.y - s.from.y) * k };
    }
    left -= s.length;
  }
  return { ...path.points[path.points.length - 1] };
}

export const inRange = (pad, point) => Math.hypot(pad.x - point.x, pad.y - point.y) <= TOWER.range;

// ---- a game ----
export function newGame(level, mapIndex = 0) {
  const map = MAPS[mapIndex] || MAPS[0];
  return {
    map: mapIndex,
    path: makePath(map.path),
    pads: map.pads,
    pace: map.speed,
    coins: START_COINS,
    hearts: HEARTS,
    towers: map.pads.map(() => null), // { factor, base, strong, reload } per pad
    wave: -1,
    queue: [],
    bugs: [],
    nextId: 0,
    spawnIn: 0,
    stopped: 0,
    leaked: 0,
    total: level.waves.reduce((sum, w) => sum + w.size, 0),
  };
}

// What a tap on a tower kind would cost on pad `pad`: building, changing to
// another kind, or upgrading (`factor` is upgradeOf the tower's own).
// null when it can't be done.
export function priceOf(game, pad, factor) {
  const now = game.towers[pad];
  if (!now) return TOWER.cost;
  if (now.factor === factor) return null;
  if (!now.strong && factor === upgradeOf(now.base)) return TOWER.upgrade;
  return TOWER.change;
}

// Build, change or upgrade the tower on pad `pad`. Returns false when there
// isn't enough money or it is already that kind.
export function build(game, pad, factor) {
  const cost = priceOf(game, pad, factor);
  if (cost === null || game.coins < cost) return false;
  const now = game.towers[pad];
  game.coins -= cost;
  if (now && cost === TOWER.upgrade && factor === upgradeOf(now.base)) game.towers[pad] = { factor, base: now.base, strong: true, reload: 0 };
  else game.towers[pad] = { factor, base: factor, strong: false, reload: 0 };
  return true;
}

// Start wave `index` with its numbers (from waveNumbers).
export function startWave(game, level, index, numbers) {
  const wave = level.waves[index];
  game.wave = index;
  game.speed = wave.speed * game.pace;
  const last = numbers.length - 1;
  const firstShield = numbers.length - (wave.boss ? 1 : 0) - wave.shield;
  game.queue = numbers.map((number, i) => {
    if (wave.boss && i === last) return { number, hp: 2, boss: true };
    return { number, hp: i >= firstShield ? 2 : 1, boss: false };
  });
  game.spawnIn = 0;
}

export const waveOver = (game) => game.queue.length === 0 && game.bugs.length === 0;
export const castleFell = (game) => game.hearts <= 0;

// Can this tower hit this bug? A boss takes one hit from each tower kind.
const canHit = (tower, bug) => bug.hp > 0 && stops(tower.factor, bug.number) && !(bug.boss && bug.hitBy.includes(tower.base));

// Moves the game on `dt` seconds. Returns what happened, in order:
//   { type: 'spawn', bug } · { type: 'hit', pad, bug, factor, stopped } ·
//   { type: 'leak', bug, damage }
// A tower fires at the bug furthest along that it can hit and that is in
// range. A strong (upgraded) tower takes 2 off a shield bug; a boss counts
// each tower kind once.
export function step(game, dt) {
  const events = [];
  game.spawnIn -= dt;
  if (game.queue.length && game.spawnIn <= 0) {
    const { number, hp, boss } = game.queue.shift();
    const bug = { id: game.nextId++, number, hp, boss, hitBy: [], distance: 0 };
    game.bugs.push(bug);
    game.spawnIn = boss ? SPAWN_EVERY * 1.5 : SPAWN_EVERY;
    events.push({ type: 'spawn', bug });
  }
  game.bugs.forEach((bug) => {
    bug.distance += game.speed * (bug.boss ? 0.75 : 1) * dt;
  });
  game.bugs
    .filter((bug) => bug.distance >= game.path.length)
    .forEach((bug) => {
      const damage = bug.boss ? BOSS_DAMAGE : 1;
      game.leaked += 1;
      game.hearts = Math.max(0, game.hearts - damage);
      events.push({ type: 'leak', bug, damage });
    });
  game.bugs = game.bugs.filter((bug) => bug.distance < game.path.length);

  game.towers.forEach((tower, pad) => {
    if (!tower) return;
    tower.reload = Math.max(0, tower.reload - dt);
    if (tower.reload > 0) return;
    const target = game.bugs
      .filter((bug) => canHit(tower, bug) && inRange(game.pads[pad], pointAt(game.path, bug.distance)))
      .sort((a, b) => b.distance - a.distance)[0];
    if (!target) return;
    tower.reload = tower.strong ? TOWER.strongReload : TOWER.reload;
    if (target.boss) {
      target.hitBy.push(tower.base);
      target.hp -= 1;
    } else target.hp -= tower.strong ? 2 : 1;
    const stopped = target.hp <= 0;
    if (stopped) {
      game.stopped += 1;
      game.coins += target.boss ? 3 : 1;
    }
    events.push({ type: 'hit', pad, bug: target, factor: tower.factor, stopped });
  });
  game.bugs = game.bugs.filter((bug) => bug.hp > 0);
  return events;
}

// For the hint: the empty stone next to the most path.
export function bestEmptyPad(game) {
  const cover = game.pads.map((pad) => {
    let n = 0;
    for (let d = 0; d < game.path.length; d += 20) if (inRange(pad, pointAt(game.path, d))) n++;
    return n;
  });
  const empty = game.pads.map((_, i) => i).filter((i) => !game.towers[i]);
  return empty.sort((a, b) => cover[b] - cover[a])[0] ?? null;
}

// ---- stars and maps ----
// Stars for a round: none if the castle fell, else 1, 2 with 7 hearts or
// more, 3 with all 10.
export const starsFor = (game) => (castleFell(game) ? 0 : 1 + (game.hearts >= 7 ? 1 : 0) + (game.hearts === HEARTS ? 1 : 0));

// The saved record for one level: { stars: [best per map] }.
export const emptyRecord = () => ({ stars: MAPS.map(() => 0) });

// A map is open when it is the first or the one before it has a star.
export const mapOpen = (record, index) => index === 0 || (record.stars[index - 1] || 0) > 0;

// The record after a round on `mapIndex` that earned `stars`; also says
// which map that opened, if any.
export function recordRound(record, mapIndex, stars) {
  const before = MAPS.map((_, i) => mapOpen(record, i));
  const next = { stars: MAPS.map((_, i) => Math.max(record.stars[i] || 0, i === mapIndex ? stars : 0)) };
  const opened = MAPS.findIndex((_, i) => mapOpen(next, i) && !before[i]);
  return { record: next, opened: opened >= 0 ? opened : null };
}
