// Connect the Dots' rules (logic/connectDots.js).
import { LEVELS, allLabels, closestPair, dotLabels, getLevel, placeDots, stepOf, traceOutline } from '../src/logic/connectDots';

// A mask from rows of '#' (solid) and '.' (empty).
function maskOf(rows) {
  const w = rows[0].length;
  return { w, h: rows.length, mask: rows.join('').split('').map((c) => c === '#') };
}

describe('Connect the Dots', () => {
  it('numbers each picture 1, 2, 3... or skip-counts', () => {
    expect(dotLabels(LEVELS.ten, 0)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(dotLabels(LEVELS.twenty, 2)).toHaveLength(20);
    expect(dotLabels(LEVELS.skip, 0).slice(0, 3)).toEqual([2, 4, 6]);
    expect(dotLabels(LEVELS.skip, 1).at(-1)).toBe(75);
    expect(dotLabels(LEVELS.skip, 2).at(-1)).toBe(150);
    expect(stepOf(LEVELS.skip, 1)).toBe(5);
    expect(stepOf(LEVELS.ten, 1)).toBe(1);
    expect(getLevel('nope')).toBe(LEVELS.ten);
  });

  it('splits the whole alphabet over the letter pictures, in order', () => {
    const english = 'abcdefghijklmnopqrstuvwxyz'.split('');
    const parts = [0, 1].map((i) => dotLabels(LEVELS.letters, i, english));
    expect(parts.flat()).toEqual(english);
    expect(parts[0]).toHaveLength(13);
    const hebrew = [...'אבגדהוזחטיכלמנסעפצקרשת'];
    expect([0, 1].flatMap((i) => dotLabels(LEVELS.letters, i, hebrew))).toEqual(hebrew);
    expect(allLabels(LEVELS.letters, hebrew)).toHaveLength(22);
    expect(allLabels(LEVELS.skip)).toContain(150);
  });

  it('traces a shape clockwise from its top-left cell', () => {
    const { mask, w, h } = maskOf(['.....', '.###.', '.###.', '.###.', '.....']);
    const outline = traceOutline(mask, w, h);
    expect(outline[0]).toEqual([1, 1]);
    expect(outline[1]).toEqual([2, 1]); // east first: clockwise on screen
    expect(outline).toHaveLength(8); // the ring around the middle cell
    expect(outline.some(([x, y]) => x === 2 && y === 2)).toBe(false);
  });

  it('traces only the largest part, round its outside', () => {
    const { mask, w, h } = maskOf(['#.......', '........', '..#####.', '..#...#.', '..#####.', '........']);
    const outline = traceOutline(mask, w, h);
    expect(outline[0]).toEqual([2, 2]);
    expect(outline.every(([x, y]) => x >= 2 && y >= 2)).toBe(true);
    expect(outline).toHaveLength(12);
    expect(traceOutline([false, false], 2, 1)).toEqual([]);
  });

  it('spreads the dots evenly round the outline', () => {
    const { mask, w, h } = maskOf(['..........', '.########.', '.########.', '.########.', '.########.', '.########.', '.########.', '.########.', '.########.', '..........']);
    const dots = placeDots(traceOutline(mask, w, h), 4);
    expect(dots).toHaveLength(4);
    expect(dots[0]).toEqual({ x: 1, y: 1 });
    // The square's perimeter is 28 cells, so a dot every 7.
    expect(closestPair(dots)).toBeCloseTo(7, 5);
    expect(placeDots([], 3)).toEqual([]);
  });
});
