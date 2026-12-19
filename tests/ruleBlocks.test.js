import { describe, expect, it } from 'vitest';
import { MAPS, POINTS, allMaps, cellOf, indexOf, knownPlan, mapMoves, move, newPuzzle, newRound, nextTap, points, qualities, readRules, restart, solve, solved, startPlan, undo, walkTo } from '../src/logic/ruleBlocks';

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sentences = (puzzle) =>
  readRules(puzzle)
    .map((r) => `${r.noun} ${r.not ? 'is not' : 'is'} ${r.quality}`)
    .sort();

// Plays a puzzle the way a child follows the hint: walk to the spot, push.
function play(puzzle, plan) {
  for (let guard = 0; guard < 200 && !solved(puzzle); guard++) {
    const tap = nextTap(puzzle, plan);
    if (!tap) return false;
    if (tap.dir) {
      const event = move(puzzle, tap.dir);
      if (event.pushed[0] === plan[0].block) plan = plan.slice(1);
      else plan = solve(puzzle, 100000);
    } else walkTo(puzzle, tap.cell).forEach((dir) => move(puzzle, dir));
  }
  return solved(puzzle);
}

describe('rule blocks maps', () => {
  it('a round has one map from each stage', () => {
    const round = newRound(seeded());
    expect(round).toHaveLength(3);
    round.forEach((entry, i) => expect(MAPS[i]).toContain(entry));
  });

  it("every map's own way through works, in both reading directions", () => {
    for (const entry of allMaps()) {
      for (const rtl of [false, true]) {
        const puzzle = newPuzzle(entry, { rtl });
        mapMoves(entry, { rtl }).forEach((dir) => expect(move(puzzle, dir).type).not.toBe('blocked'));
        expect(solved(puzzle)).toBe(true);
        expect(startPlan(entry, { rtl }).length).toBeGreaterThan(0);
      }
    }
  });

  it('every map is solved by following the hint', () => {
    for (const entry of allMaps()) {
      for (const rtl of [false, true]) expect(play(newPuzzle(entry, { rtl }), startPlan(entry, { rtl }))).toBe(true);
    }
  });

  it('no map can be done without changing a rule', () => {
    for (const entry of allMaps()) {
      const plain = { map: entry.map.map((row) => row.replace(/[A-Z=!]/g, '.')) };
      expect(solve(newPuzzle(plain), 100000)).toBeNull();
    }
  });
});

describe('rule blocks sentences', () => {
  it('reads across and down, and things keep their everyday rules', () => {
    const puzzle = newPuzzle({ map: ['#######', '#R=L.T#', '#....=#', '#@...G#', '#######'] });
    expect(sentences(puzzle)).toEqual(['rock is light', 'tree is goal']);
    const now = qualities(puzzle);
    expect([...now.rock].sort()).toEqual(['light', 'solid']);
    expect([...now.tree].sort()).toEqual(['goal', 'solid']);
    expect([...now.pond]).toEqual(['solid']);
    expect([...now.honey]).toEqual(['goal']);
  });

  it('a NOT wins over an IS', () => {
    const puzzle = newPuzzle({ map: ['########', '#P=S...#', '#P=!S..#', '#@.....#', '########'] });
    expect(sentences(puzzle)).toEqual(['pond is not solid', 'pond is solid']);
    expect(qualities(puzzle).pond.has('solid')).toBe(false);
  });

  it('reads right to left on a mirrored map', () => {
    const entry = { map: ['#######', '#R=L..#', '#@....#', '#######'] };
    const puzzle = newPuzzle(entry, { rtl: true });
    const rock = puzzle.blocks.findIndex((b) => b.kind === 'word' && b.id === 'rock');
    expect(cellOf(puzzle, puzzle.at[rock])).toEqual({ x: 5, y: 1 });
    expect(sentences(puzzle)).toEqual(['rock is light']);
    // The same blocks read left to right on a mirrored board say nothing.
    expect(sentences(newPuzzle({ map: ['#######', '#L=R..#', '#@....#', '#######'] }))).toEqual([]);
  });
});

describe('rule blocks moves', () => {
  it('solid things block, word rows push, walls stop a push', () => {
    const puzzle = newPuzzle({ map: ['########', '#@r....#', '#.R=...#', '#......#', '########'] });
    expect(move(puzzle, 'right').type).toBe('blocked');
    move(puzzle, 'down');
    const pushed = move(puzzle, 'right');
    expect(pushed.type).toBe('push');
    expect(pushed.pushed).toHaveLength(2);
    expect(cellOf(puzzle, puzzle.at[1])).toEqual({ x: 3, y: 2 });
    move(puzzle, 'right');
    move(puzzle, 'right');
    expect(move(puzzle, 'right').type).toBe('blocked');
    expect(undo(puzzle)).toBe(true);
    expect(cellOf(puzzle, puzzle.at[1])).toEqual({ x: 4, y: 2 });
  });

  it('a new sentence changes the world: a light rock moves, a goal tree ends it', () => {
    const puzzle = newPuzzle({ map: ['#########', '#R=.....#', '#..L....#', '#..@r..t#', '#.T=G...#', '#########'] });
    expect(move(puzzle, 'right').type).toBe('blocked');
    const built = move(puzzle, 'up');
    expect(built.rules).toBe(true);
    expect(sentences(puzzle)).toEqual(['rock is light', 'tree is goal']);
    move(puzzle, 'down');
    expect(move(puzzle, 'right').type).toBe('push');
    move(puzzle, 'right');
    expect(move(puzzle, 'right').type).toBe('blocked');
    ['up', 'right', 'right'].forEach((dir) => move(puzzle, dir));
    expect(move(puzzle, 'down').type).toBe('solved');
  });

  it('a pond that is not solid can be walked over', () => {
    const puzzle = newPuzzle({ map: ['#######', '#P=!S.#', '#@....#', '#ppppp#', '#..h..#', '#######'] });
    move(puzzle, 'down');
    expect(puzzle.player).toBe(indexOf(puzzle, { x: 1, y: 3 }));
    expect(move(puzzle, 'down').type).toBe('walk');
    expect(walkTo(puzzle, indexOf(puzzle, { x: 3, y: 4 }))).toEqual(['right', 'right']);
  });

  it('restart puts every block back and can be undone', () => {
    const entry = MAPS[0][0];
    const puzzle = newPuzzle(entry);
    const start = { player: puzzle.player, at: [...puzzle.at] };
    mapMoves(entry).slice(0, 5).forEach((dir) => move(puzzle, dir));
    const moved = [...puzzle.at];
    expect(restart(puzzle, start)).toBe(true);
    expect(puzzle.at).toEqual(start.at);
    expect(undo(puzzle)).toBe(true);
    expect(puzzle.at).toEqual(moved);
  });

  it('a puzzle is worth 2, or 1 once the hint had to show the way', () => {
    const puzzle = newPuzzle(MAPS[0][0]);
    expect(points(puzzle)).toBe(POINTS);
    puzzle.hinted = true;
    expect(points(puzzle)).toBe(POINTS - 1);
  });

  it("after an undo or a restart, the hint picks up the map's own way", () => {
    for (const entry of allMaps()) {
      const puzzle = newPuzzle(entry);
      const start = { player: puzzle.player, at: [...puzzle.at] };
      const moves = mapMoves(entry);
      moves.slice(0, Math.floor(moves.length / 2)).forEach((dir) => move(puzzle, dir));
      if (puzzle.history.length) {
        undo(puzzle);
        expect(play(puzzle, knownPlan(puzzle, entry))).toBe(true);
      }
      restart(puzzle, start);
      expect(knownPlan(puzzle, entry)).toEqual(startPlan(entry));
      expect(play(puzzle, knownPlan(puzzle, entry))).toBe(true);
    }
  });

  it('after a push off the plan, the hint plans again', () => {
    const entry = MAPS[1][0];
    const puzzle = newPuzzle(entry);
    // Push the S one to the right: not the map's way, still solvable.
    ['right', 'up', 'up', 'left'].forEach((dir) => move(puzzle, dir));
    expect(move(puzzle, 'right').type).toBe('push');
    const plan = solve(puzzle);
    expect(plan).not.toBeNull();
    expect(play(puzzle, plan)).toBe(true);
  });
});
