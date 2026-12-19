import { describe, expect, it } from 'vitest';
import { LEVELS, POINTS, TOTAL, allMaps, groupState, move, newPuzzle, newRound, nextTap, parseMap, points, restart, solve, solved, stuck, undo, walkTo } from '../src/logic/cratePush';

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// A tiny fixed puzzle: crates 3, 4, 5 in a row; two marks that need 7.
function tiny() {
  const board = parseMap({ map: ['#######', '#.....#', '#.ooo.#', '#..@..#', '#.aa..#', '#######'], groups: { a: '+' } });
  return { ...board, values: [3, 4, 5], groups: board.groups.map((g) => ({ ...g, target: 7 })), moves: 0, history: [], wrong: 0, wrongSeen: [] };
}

// Plays a puzzle the way a child would tap: walk to the push spot, push.
function play(puzzle) {
  for (let guard = 0; guard < 400 && !solved(puzzle); guard++) {
    const tap = nextTap(puzzle, solve(puzzle));
    if (!tap) return false;
    if (tap.dir) move(puzzle, tap.dir);
    else walkTo(puzzle, tap.cell).forEach((dir) => move(puzzle, dir));
  }
  return solved(puzzle);
}

describe('crate push maps', () => {
  it('every map has enough crates, with a spare to choose from', () => {
    for (const level of Object.values(LEVELS)) {
      for (const entry of allMaps(level)) {
        const board = parseMap(entry);
        const marks = board.groups.reduce((n, g) => n + g.marks.length, 0);
        expect(board.player).not.toBeNull();
        expect(board.crates.length).toBeGreaterThan(marks);
      }
    }
  });

  it('a round has one map from each stage', () => {
    const round = newRound(LEVELS.builders, seeded());
    expect(round).toHaveLength(3);
    round.forEach((entry, i) => expect(LEVELS.builders.maps[i]).toContain(entry));
  });

  it('every map can be solved with fresh numbers, by tapping along the hint', () => {
    const rng = seeded(11);
    for (const level of Object.values(LEVELS)) {
      for (const entry of allMaps(level)) {
        for (let k = 0; k < 4; k++) {
          const puzzle = newPuzzle(entry, level, rng);
          expect(play(puzzle)).toBe(true);
          expect(puzzle.wrong).toBe(0); // the hint never fills a colour wrongly
        }
      }
    }
  }, 60000);

  it('sums take some adding', () => {
    const rng = seeded(3);
    for (const level of Object.values(LEVELS)) {
      for (const entry of allMaps(level)) {
        newPuzzle(entry, level, rng)
          .groups.filter((g) => g.op === '+')
          .forEach((g) => expect(g.target).toBeGreaterThanOrEqual(level.least));
      }
    }
  });

  it('the 9-10 level multiplies', () => {
    const groups = allMaps(LEVELS.masters).flatMap((e) => Object.values(e.groups));
    expect(groups).toContain('x');
    expect(allMaps(LEVELS.builders).flatMap((e) => Object.values(e.groups))).not.toContain('x');
  });
});

describe('pushing crates', () => {
  it('walks, pushes and stops at walls and double crates', () => {
    const p = tiny();
    expect(move(p, 'up').type).toBe('push'); // the 4 up to the top row
    expect(p.moves).toBe(1);
    expect(p.history).toHaveLength(1);
    expect(move(p, 'up').type).toBe('blocked'); // now against the wall
    expect(move(p, 'down').type).toBe('walk');
    const r = tiny();
    r.player = 2 * r.width + 5; // right of the three crates
    expect(move(r, 'left').type).toBe('blocked');
  });

  it('a wrong sum counts once; the right one finishes; undo and restart', () => {
    const p = tiny();
    const start = { player: p.player, crates: [...p.crates] };
    // Stand above a crate and push it down twice, onto a mark.
    p.player = 1 * p.width + 2;
    expect(move(p, 'down').type).toBe('push'); // 3 to (2,3)
    expect(move(p, 'down').type).toBe('push'); // 3 to (2,4): a mark
    expect(groupState(p, p.groups[0]).on).toEqual([3, null]);
    p.player = 1 * p.width + 3;
    move(p, 'down');
    const event = move(p, 'down'); // 4 to (3,4)
    expect(event.type).toBe('solved');
    expect(points(p)).toBe(POINTS);
    expect(undo(p)).toBe(true);
    expect(solved(p)).toBe(false);
    restart(p, start);
    expect(p.crates).toEqual(start.crates);
    expect(p.history).toHaveLength(0);

    const w = tiny();
    w.player = 1 * w.width + 2;
    move(w, 'down');
    move(w, 'down');
    w.player = 1 * w.width + 4;
    move(w, 'down');
    move(w, 'down'); // 5 to (4,4): not a mark
    w.player = 4 * w.width + 5;
    const wrong = move(w, 'left'); // 5 onto (3,4): 3 + 5 = 8
    expect(wrong.type).toBe('wrong');
    expect(wrong.group.result).toBe(8);
    expect(w.wrong).toBe(1);
    undo(w);
    w.player = 4 * w.width + 5;
    move(w, 'left');
    expect(w.wrong).toBe(1); // the same numbers again don't count twice
  });

  it('a wrong sum still finishes, for 1 point', () => {
    expect(TOTAL).toBe(3 * POINTS);
    const p = tiny();
    p.wrong = 1;
    p.crates = [p.groups[0].marks[0], p.groups[0].marks[1], 2 * p.width + 4];
    expect(solved(p)).toBe(true);
    expect(points(p)).toBe(POINTS - 1);
  });

  it('notices a needed crate stuck in a corner', () => {
    const p = tiny();
    expect(stuck(p)).toBe(false);
    // 3 and 4 are the only crates that make 7 (5 would need a 2).
    p.crates = [1 * p.width + 1, 2 * p.width + 3, 2 * p.width + 4];
    expect(stuck(p)).toBe(true);
    // The spare 5 in a corner is fine.
    p.crates = [2 * p.width + 2, 2 * p.width + 3, 1 * p.width + 5];
    expect(stuck(p)).toBe(false);
  });
});
