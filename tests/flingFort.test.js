import { describe, expect, it } from 'vitest';
import { BALL_R, BLOCK, HELP_AFTER, LEVELS, MAX_PULL, SHOTS, TOWERS, aimAt, aimNumbers, answerBlock, clampPull, current, fortBlocks, guideLength, launch, newRound, next, path, shoot, slotsNow } from '../src/logic/flingFort';

const seeded = (seed = 1) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const questions = (n = SHOTS) => Array.from({ length: n }, (_, i) => ({ prompt: `${i} + 2 = ?`, speech: `${i} plus 2`, answer: i + 2, choices: [i + 2, i + 3, i + 1, i + 4] }));

// The first block the stone's path touches.
function firstBlockHit(points, blocks) {
  for (const p of points) {
    const hit = blocks.find((b) => Math.abs(p.x - b.x) < BLOCK / 2 + BALL_R && Math.abs(p.y - b.y) < BLOCK / 2 + BALL_R);
    if (hit) return hit;
  }
  return null;
}

describe('Fling Fort', () => {
  it('builds a staircase fort with a number on top of each tower', () => {
    const blocks = fortBlocks([5, 6, 7, 8]);
    expect(blocks).toHaveLength(1 + 2 + 3 + 4);
    expect(blocks.filter((b) => b.value !== null).map((b) => b.value)).toEqual([5, 6, 7, 8]);
    const tops = blocks.filter((b) => b.value !== null);
    tops.forEach((b, i) => expect(b.y).toBeLessThan(i ? tops[i - 1].y : Infinity));
  });

  it('a round has six questions with four different numbers each, the answer among them', () => {
    const round = newRound('add', questions(), seeded(2));
    expect(round.shots).toHaveLength(SHOTS);
    round.shots.forEach((s) => {
      expect(s.slots).toHaveLength(4);
      expect(new Set(s.slots).size).toBe(4);
      expect(s.slots).toContain(s.answer);
    });
    // Too few choices are filled in with near numbers.
    const short = newRound('add', [{ answer: 0, choices: [0, 1] }], seeded(1));
    expect(short.shots[0].slots.sort()).toEqual([0, 1, 2, 3]);
  });

  it('pulls stretch at most MAX_PULL, and the stone flies the other way', () => {
    expect(clampPull(-300, 400).length).toBe(MAX_PULL);
    const v = launch({ dx: -100, dy: 100 });
    expect(v.vx).toBeGreaterThan(0);
    expect(v.vy).toBeLessThan(0);
    expect(aimNumbers({ dx: -100, dy: 100 }).angle).toBe(45);
    expect(aimNumbers({ dx: -MAX_PULL, dy: 0 }).power).toBe(10);
  });

  it('a pull can be found for every slot, and its path touches that block first', () => {
    const round = newRound('add', questions(), seeded(3));
    const blocks = fortBlocks([1, 2, 3, 4]);
    TOWERS.forEach((_, t) => {
      const target = blocks.filter((b) => b.value !== null)[t];
      const pull = aimAt(target.x - 20, target.y - 10);
      expect(pull).not.toBeNull();
      expect(firstBlockHit(path(pull), blocks)).toBe(target);
    });
    expect(answerBlock(current(round)).x).toBe(TOWERS[current(round).slots.indexOf(current(round).answer)].x);
  });

  it('the right block scores on the first shot only', () => {
    const round = newRound('add', questions(), seeded(4));
    expect(shoot(round, current(round).answer).result).toBe('right');
    expect(round.score).toBe(1);
    next(round);
    const shot = current(round);
    const wrong = shot.slots.find((v) => v !== shot.answer);
    expect(shoot(round, wrong)).toEqual({ result: 'wrong', value: wrong });
    expect(slotsNow(shot)).toContain(null);
    expect(slotsNow(shot)).not.toContain(wrong);
    expect(shoot(round, shot.answer).result).toBe('right');
    expect(round.score).toBe(1);
  });

  it('a miss is too short or too long, and two misses show the whole path', () => {
    const round = newRound('big', questions(), seeded(5));
    expect(guideLength(round)).toBe(LEVELS.big.guide);
    const target = TOWERS[current(round).slots.indexOf(current(round).answer)];
    expect(shoot(round, null, 500).result).toBe('short');
    expect(shoot(round, null, target.x + 200).result).toBe('long');
    expect(current(round).misses).toBe(HELP_AFTER);
    expect(guideLength(round)).toBe(1);
  });

  it('ends after six questions', () => {
    const round = newRound('times', questions(), seeded(6));
    let n = 0;
    do {
      shoot(round, current(round).answer);
      n += 1;
    } while (next(round));
    expect(n).toBe(SHOTS);
    expect(round.finished).toBe(true);
    expect(round.score).toBe(SHOTS);
  });
});
