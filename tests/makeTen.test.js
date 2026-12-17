// Make 10's rules (logic/makeTen.js).
import { COLUMNS, LEVELS, ROWS, allPairs, canDrop, drop, getLevel, isFull, newJar, nextNumber, popColumns } from '../src/logic/makeTen';

// A seeded random, so each test sees the same numbers.
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const empty = () => Array.from({ length: COLUMNS }, () => []);

describe('Make 10', () => {
  it('has a level for 10, 20 and 100, each with numbers that pair up', () => {
    expect(getLevel('ten').target).toBe(10);
    expect(getLevel('nope')).toBe(LEVELS.ten);
    Object.values(LEVELS).forEach((level) => {
      expect(allPairs(level).length).toBeGreaterThan(0);
      allPairs(level).forEach(({ a, b }) => expect(a + b).toBe(level.target));
    });
    expect(allPairs(LEVELS.ten)).toHaveLength(9);
    expect(LEVELS.hundred.numbers.every((n) => n % 5 === 0)).toBe(true);
  });

  it('starts with a few numbers on the bottom row, none already a pair', () => {
    for (let seed = 1; seed < 40; seed++) {
      const level = LEVELS.ten;
      const jar = newJar(level, seeded(seed));
      expect(jar).toHaveLength(COLUMNS);
      expect(jar.flat()).toHaveLength(level.start);
      jar.forEach((column) => expect(column.length).toBeLessThanOrEqual(1));
      for (let c = 1; c < COLUMNS; c++) if (jar[c].length && jar[c - 1].length) expect(jar[c][0] + jar[c - 1][0]).not.toBe(10);
    }
  });

  it('drops a number to the bottom of its column', () => {
    const result = drop(empty(), 2, 4, 10);
    expect(result.landed).toEqual({ column: 2, row: 0 });
    expect(result.jar[2]).toEqual([4]);
    expect(result.pops).toEqual([]);
  });

  it('pops a number with the partner it lands on or beside', () => {
    const jar = empty();
    jar[1] = [3];
    jar[2] = [5, 1];
    const onTop = drop(jar, 1, 7, 10);
    expect(onTop.pops).toHaveLength(1);
    expect(onTop.pops[0].a).toEqual({ column: 1, row: 1, value: 7 });
    expect(onTop.pops[0].b).toEqual({ column: 1, row: 0, value: 3 });
    expect(onTop.jar[1]).toEqual([]);
    // Beside: lands at row 1 of column 3, next to the 1 in column 2.
    const jar2 = empty();
    jar2[2] = [5, 1];
    jar2[3] = [2];
    const beside = drop(jar2, 3, 9, 10);
    expect(beside.pops[0].b).toEqual({ column: 2, row: 1, value: 1 });
    expect(beside.jar[2]).toEqual([5]);
    expect(beside.jar[3]).toEqual([2]);
  });

  it('lets what was on top fall, and pops again in a chain', () => {
    // 5 lands beside the 5: they pop, and nothing else moves.
    const jar = empty();
    jar[0] = [2, 5];
    jar[1] = [3];
    const single = drop(jar, 1, 5, 10);
    expect(single.pops).toHaveLength(1);
    expect(single.jar[0]).toEqual([2]);
    expect(single.jar[1]).toEqual([3]);
    // 4 lands beside the 6 and they pop; the 9 above the 6 falls onto the 1
    // and they pop too.
    const chain = empty();
    chain[0] = [1, 6, 9];
    chain[1] = [5];
    const result = drop(chain, 1, 4, 10);
    expect(result.pops).toHaveLength(2);
    expect([result.pops[0].a.value, result.pops[0].b.value]).toEqual([4, 6]);
    expect([result.pops[1].a.value, result.pops[1].b.value].sort()).toEqual([1, 9]);
    expect(result.jar[0]).toEqual([]);
    expect(result.jar[1]).toEqual([5]);
  });

  it('will not drop into a full column, and knows a full jar', () => {
    const jar = empty().map(() => Array.from({ length: ROWS }, () => 1));
    expect(canDrop(jar, 0)).toBe(false);
    expect(drop(jar, 0, 9, 10)).toBeNull();
    expect(isFull(jar)).toBe(true);
    expect(isFull(empty())).toBe(false);
  });

  it('finds the columns where a number pops at once', () => {
    const jar = empty();
    jar[0] = [3];
    jar[3] = [6, 4];
    expect(popColumns(jar, 7, 10)).toEqual([0, 1]);
    expect(popColumns(jar, 6, 10)).toEqual([3]);
  });

  it('mostly gives a number whose partner it can land next to', () => {
    const level = LEVELS.ten;
    const jar = empty();
    jar[2] = [3];
    const rng = seeded(7);
    let partner = 0;
    for (let i = 0; i < 200; i++) {
      const n = nextNumber(jar, level, rng);
      expect(level.numbers).toContain(n);
      if (n === 7) partner += 1;
    }
    expect(partner).toBeGreaterThan(120);
  });
});
