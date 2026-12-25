import { islandComplete, islandOutline, pageOf, pathPages, pathStops, stopStatus } from '../src/logic/islandPath';
import { awardStickers, CHEST_STICKERS } from '../src/logic/stickers';
import { skillsFor } from '../src/curriculum/skills';

const PASSED = { attempts: 10, correct: 10, bestScore: 10, passedDays: ['2026-10-16'], box: 1, lastPlayed: '2026-10-16', dueDate: '2099-01-01' };
const MASTERED = { ...PASSED, passedDays: ['2026-10-15', '2026-10-16'] };

describe('island paths', () => {
  it('lays out every island band on screen, stops apart, chest last', () => {
    [1, 2, 3, 5, 6, 7, 11, 12].forEach((count) => {
      const { stops, chest } = pathStops(count);
      expect(stops).toHaveLength(count);
      [...stops, chest].forEach(({ x, y }) => {
        expect(x).toBeGreaterThanOrEqual(80);
        expect(x).toBeLessThanOrEqual(1200);
        expect(y).toBeGreaterThan(200);
        expect(y).toBeLessThan(640);
      });
      const all = [...stops, chest];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y)).toBeGreaterThan(120);
    });
  });

  it('splits a long path into even pages of at most 10 stops', () => {
    expect(pathPages(0)).toEqual([{ start: 0, end: 0 }]);
    expect(pathPages(10)).toEqual([{ start: 0, end: 10 }]);
    expect(pathPages(17)).toEqual([{ start: 0, end: 9 }, { start: 9, end: 17 }]);
    expect(pathPages(21).map(({ start, end }) => end - start)).toEqual([7, 7, 7]);
    const pages = pathPages(17);
    expect(pageOf(0, pages)).toBe(0);
    expect(pageOf(8, pages)).toBe(0);
    expect(pageOf(9, pages)).toBe(1);
    expect(pageOf(16, pages)).toBe(1);
  });

  it('keeps the names under stops from crowding on every island page', () => {
    ['math', 'literacy', 'logic', 'science', 'sel'].forEach((subject) =>
      ['sprouts', 'builders', 'explorers', 'masters'].forEach((band) => {
        const pages = pathPages(skillsFor({ subject, band }).length);
        const options = pages.length > 1 ? { left: 190, right: 1090 } : {};
        pages.forEach(({ start, end }) => {
          expect(end - start).toBeLessThanOrEqual(10);
          const { stops, chest } = pathStops(end - start, { top: 330, bottom: 540, ...options });
          const all = [...stops, chest];
          // Names are wrapped at 170 wide: stops on one row stay further apart.
          for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (all[i].y === all[j].y) expect(Math.abs(all[i].x - all[j].x)).toBeGreaterThanOrEqual(150);
        });
      }),
    );
  });

  it('winds back on the second row', () => {
    const { stops } = pathStops(11);
    expect(stops[0].y).toBeLessThan(stops[10].y);
    expect(stops[0].x).toBeLessThan(stops[5].x);
    expect(stops[6].x).toBeGreaterThan(stops[10].x);
  });

  it('draws the same island outline every time', () => {
    expect(islandOutline(3, 200, 150)).toEqual(islandOutline(3, 200, 150));
    expect(islandOutline(3, 200, 150)).not.toEqual(islandOutline(4, 200, 150));
    islandOutline(2, 200, 150).forEach(({ x, y }) => expect(Math.hypot(x / 100, y / 75)).toBeLessThan(1.2));
  });

  it('says how far along the path a child is', () => {
    const skills = skillsFor({ subject: 'math', band: 'sprouts' });
    const [first] = skills;
    expect(stopStatus(first, {})).toBe('ready');
    expect(stopStatus(first, { [first.id]: PASSED })).toBe('passed');
    expect(stopStatus(first, { [first.id]: MASTERED })).toBe('mastered');
    expect(stopStatus(skills.find((s) => s.prereqs.length), {})).toBe('locked');
    expect(islandComplete(skills, {})).toBe(false);
    expect(islandComplete(skills, Object.fromEntries(skills.map((s) => [s.id, PASSED])))).toBe(true);
  });

  it('gives a chest sticker once per island band', () => {
    const first = awardStickers([], [{ kind: 'chest', ref: 'math-sprouts' }], '2026-10-17');
    expect(first.earned[0].emoji).toBe(CHEST_STICKERS[0]);
    expect(awardStickers(first.stickers, [{ kind: 'chest', ref: 'math-sprouts' }], '2026-10-18').earned).toHaveLength(0);
  });
});
