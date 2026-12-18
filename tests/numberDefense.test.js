// Number Defense's rules (logic/numberDefense.js).
import { BOSS_DAMAGE, HEARTS, LEVELS, MAPS, SPAWN_EVERY, START_COINS, TOWER, allFacts, bestEmptyPad, bossNumbers, build, castleFell, emptyRecord, getLevel, inRange, makePath, mapOpen, newGame, pointAt, priceOf, recordRound, starsFor, startWave, step, stops, tableNumbers, upgradeOf, waveNumbers, waveOver } from '../src/logic/numberDefense';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Runs the game for `seconds` in small steps; returns every event.
function run(game, seconds, dt = 0.05) {
  const events = [];
  for (let t = 0; t < seconds; t += dt) events.push(...step(game, dt));
  return events;
}
const longEnough = (game, count) => game.path.length / (game.speed * 0.75) + count * SPAWN_EVERY * 1.5 + 1;

describe('Number Defense', () => {
  it('has times-table numbers and the fact for each tower', () => {
    expect(getLevel('nope')).toBe(LEVELS.twoFive);
    expect(tableNumbers(2)).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
    expect(tableNumbers(7)).toEqual([14, 21, 28, 35, 42, 49, 56, 63, 70]);
    Object.values(LEVELS).forEach((level) => {
      allFacts(level).forEach(({ number, a, b }) => {
        expect(level.factors).toContain(a);
        expect(a * b).toBe(number);
      });
      // Boss numbers are in two tables.
      expect(bossNumbers(level).length).toBeGreaterThan(0);
      bossNumbers(level).forEach((n) => expect(level.factors.filter((f) => stops(f, n)).length).toBeGreaterThanOrEqual(2));
    });
    expect(allFacts(LEVELS.twoFive).filter((f) => f.number === 20)).toHaveLength(3);
  });

  it('makes waves from their own tables, with a boss last in the final wave', () => {
    for (let seed = 1; seed < 30; seed++) {
      Object.values(LEVELS).forEach((level) => {
        level.waves.forEach((wave) => {
          const numbers = waveNumbers(level, wave, seeded(seed));
          expect(numbers).toHaveLength(wave.size);
          const plain = wave.boss ? numbers.slice(0, -1) : numbers;
          plain.forEach((n) => expect(wave.focus.some((f) => stops(f, n))).toBe(true));
          wave.focus.forEach((f) => expect(plain.some((n) => stops(f, n))).toBe(true));
          if (wave.boss) expect(bossNumbers(level)).toContain(numbers.at(-1));
        });
        expect(level.waves.reduce((sum, w) => sum + w.size, 0)).toBe(24);
      });
    }
  });

  it('every map runs from off screen to the castle, with every stone near the path', () => {
    MAPS.forEach((map) => {
      const path = makePath(map.path);
      expect(pointAt(path, 0)).toEqual(map.path[0]);
      expect(map.path[0].x).toBeLessThan(0);
      expect(pointAt(path, path.length + 50)).toEqual(map.path.at(-1));
      map.pads.forEach((pad) => {
        let near = false;
        let onPath = false;
        for (let d = 0; d < path.length; d += 10) {
          const p = pointAt(path, d);
          near = near || inRange(pad, p);
          onPath = onPath || Math.hypot(p.x - pad.x, p.y - pad.y) < 80;
        }
        expect(near).toBe(true);
        expect(onPath).toBe(false);
      });
    });
  });

  it('builds with coins; changing costs less; an upgrade doubles the table', () => {
    const game = newGame(LEVELS.twoFive);
    expect(game.coins).toBe(START_COINS);
    expect(build(game, 0, 2)).toBe(true);
    expect(build(game, 0, 2)).toBe(false);
    expect(build(game, 1, 5)).toBe(true);
    expect(game.coins).toBe(START_COINS - 2 * TOWER.cost);
    expect(build(game, 2, 10)).toBe(false); // no money left
    game.coins = 10;
    expect(priceOf(game, 0, upgradeOf(2))).toBe(TOWER.upgrade);
    expect(priceOf(game, 0, 10)).toBe(TOWER.change);
    expect(build(game, 0, 4)).toBe(true);
    expect(game.towers[0]).toMatchObject({ factor: 4, base: 2, strong: true });
    expect(priceOf(game, 0, 8)).toBe(TOWER.change); // no second upgrade
    expect(build(game, 0, 10)).toBe(true);
    expect(game.towers[0]).toMatchObject({ factor: 10, base: 10, strong: false });
    expect(game.coins).toBe(10 - TOWER.upgrade - TOWER.change);
  });

  it('a tower stops only numbers in its table; the rest cost the castle a heart', () => {
    const level = LEVELS.twoFive;
    const game = newGame(level);
    build(game, 1, 5); // the middle stone
    startWave(game, level, 0, [15, 7, 20]);
    const events = run(game, longEnough(game, 3));
    expect(events.filter((e) => e.type === 'spawn')).toHaveLength(3);
    const hits = events.filter((e) => e.type === 'hit');
    expect(hits.every((e) => e.factor === 5 && e.bug.number % 5 === 0)).toBe(true);
    expect(events.filter((e) => e.type === 'leak').map((e) => e.bug.number)).toEqual([7]);
    expect(game.stopped).toBe(2);
    expect(game.hearts).toBe(HEARTS - 1);
    expect(game.coins).toBe(START_COINS - TOWER.cost + 2);
    expect(waveOver(game)).toBe(true);
    expect(starsFor(game)).toBe(2);
  });

  it('a shield takes two hits, or one from an upgraded tower', () => {
    const level = LEVELS.tables;
    const game = newGame(level);
    build(game, 1, 3);
    startWave(game, level, 1, [21, 63, 7 * 3, 9, 18, 27, 36, 45]); // wave 2 shields the last 2
    expect(game.queue.map((b) => b.hp)).toEqual([1, 1, 1, 1, 1, 1, 2, 2]);
    const strong = newGame(level);
    strong.coins = 20;
    build(strong, 1, 3);
    build(strong, 1, 6);
    startWave(strong, level, 1, [6, 6, 6, 6, 6, 6, 36, 54]);
    const hits = run(strong, longEnough(strong, 8)).filter((e) => e.type === 'hit');
    expect(hits.filter((e) => e.bug.number === 36)).toHaveLength(1);
    expect(strong.stopped).toBe(8);
  });

  it('a boss needs two different towers, and costs three hearts if it gets through', () => {
    const level = LEVELS.twoFive;
    const numbers = [2, 4, 6, 8, 10, 12, 14, 16, 18, 30];
    const one = newGame(level);
    one.coins = 20;
    build(one, 1, 2);
    build(one, 3, 2);
    startWave(one, level, 2, numbers);
    expect(one.queue.at(-1)).toMatchObject({ number: 30, boss: true, hp: 2 });
    run(one, longEnough(one, 10));
    expect(one.stopped).toBe(9); // two ×2 towers can't stop it
    expect(one.hearts).toBe(HEARTS - BOSS_DAMAGE);

    const two = newGame(level);
    two.coins = 20;
    build(two, 1, 2);
    build(two, 3, 5);
    startWave(two, level, 2, numbers);
    const hits = run(two, longEnough(two, 10)).filter((e) => e.type === 'hit' && e.bug.number === 30);
    expect(hits.map((e) => e.factor).sort()).toEqual([2, 5]);
    expect(two.stopped).toBe(10);
    expect(two.hearts).toBe(HEARTS);
  });

  it('the castle falls at no hearts', () => {
    const game = newGame(LEVELS.twoFive);
    startWave(game, LEVELS.twoFive, 1, [5, 15, 25, 35, 45, 5, 15, 25]);
    game.hearts = 3;
    run(game, longEnough(game, 8));
    expect(castleFell(game)).toBe(true);
    expect(starsFor(game)).toBe(0);
  });

  it('a map opens when the one before it is won with the castle standing', () => {
    let record = emptyRecord();
    expect(MAPS.map((_, i) => mapOpen(record, i))).toEqual([true, false, false]);
    let result = recordRound(record, 0, 0);
    expect(result.opened).toBeNull();
    result = recordRound(result.record, 0, 2);
    expect(result.opened).toBe(1);
    record = result.record;
    expect(record.stars).toEqual([2, 0, 0]);
    // A worse round never lowers the best.
    expect(recordRound(record, 0, 1).record.stars[0]).toBe(2);
    expect(recordRound(record, 1, 3)).toEqual({ record: { stars: [2, 3, 0] }, opened: 2 });
  });

  it('hints at an empty stone', () => {
    const game = newGame(LEVELS.twoFive);
    const first = bestEmptyPad(game);
    expect(first).not.toBeNull();
    build(game, first, 2);
    expect(bestEmptyPad(game)).not.toBe(first);
    game.towers = game.towers.map(() => ({ factor: 2, base: 2, strong: false, reload: 0 }));
    expect(bestEmptyPad(game)).toBeNull();
  });
});
