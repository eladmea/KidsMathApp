import { describe, expect, it } from 'vitest';
import { AIR, LEVELS, LIFT_AFTER, SAFE, TOTAL, advance, allValues, cactiShown, height, jump, jumpWindow, label, newRun, nextPart, numberText, retry } from '../src/logic/beatRunner';

const DT = 1 / 60;

// Runs the current part to its end; `when(window)` gives the time to jump
// for each cactus (null: don't jump). Returns every event.
function play(run, when = (w) => (w.from + w.to) / 2) {
  const events = [];
  let planned = null;
  for (let i = 0; i < 10000 && !run.part.done && !run.part.fallen; i++) {
    const w = jumpWindow(run);
    if (w && planned !== w.mark && run.part.time + DT >= (when(w) ?? Infinity)) {
      planned = w.mark;
      jump(run);
    }
    events.push(...advance(run, DT));
  }
  return events;
}

describe('Beat Runner', () => {
  it('builds three parts of six cacti on the skip count', () => {
    const run = newRun('twos');
    expect(run.parts.map((p) => [p.by, p.night])).toEqual([
      [2, false],
      [2, true],
      [5, false],
    ]);
    expect(run.parts[0].cacti).toEqual([2, 4, 6, 8, 10, 12]);
    expect(run.parts[2].cacti).toEqual([5, 10, 15, 20, 25, 30]);
  });

  it('picks two different counts for the middle level', () => {
    for (let s = 0; s < 20; s++) {
      const run = newRun('steps', () => s / 20);
      expect(run.parts[0].by).not.toBe(run.parts[2].by);
      expect(run.parts[0].by).toBe(run.parts[1].by);
    }
  });

  it('labels halves as fractions', () => {
    const run = newRun('halves');
    expect(run.parts[0].cacti.slice(0, 3)).toEqual([3, 6, 9]);
    expect(run.parts[0].cacti.map((m) => label(run, m))).toEqual([1.5, 3, 4.5, 6, 7.5, 9]);
    expect(allValues(LEVELS.halves)).toContain(12.5);
    expect([0.5, 1.5, 3, 12.5].map((v) => numberText(v))).toEqual(['½', '1½', '3', '12½']);
  });

  it('jumping inside the window clears every cactus and counts them', () => {
    const run = newRun('twos');
    const events = play(run);
    expect(events.filter((e) => e.type === 'clear').map((e) => e.value)).toEqual([2, 4, 6, 8, 10, 12]);
    expect(events.filter((e) => e.type === 'part')).toEqual([{ type: 'part', points: 2 }]);
  });

  it('the window edges work, just outside them bumps', () => {
    for (const levelId of Object.keys(LEVELS)) {
      const b = LEVELS[levelId].beat;
      expect(play(newRun(levelId), (w) => w.from + DT + 0.005).some((e) => e.type === 'part')).toBe(true);
      expect(play(newRun(levelId), (w) => w.to - 0.02).some((e) => e.type === 'part')).toBe(true);
      expect(play(newRun(levelId), (w) => w.to + 0.03).some((e) => e.type === 'bump')).toBe(true);
      expect(play(newRun(levelId), (w) => w.from - 0.05 * b - DT).some((e) => e.type === 'bump')).toBe(true);
    }
    expect(AIR - 2 * SAFE).toBeGreaterThan(0.6);
  });

  it('not jumping bumps into the first cactus and stops the part', () => {
    const run = newRun('twos');
    const events = play(run, () => null);
    expect(events.at(-1)).toEqual({ type: 'bump', mark: 2 });
    expect(run.part.fallen).toBe(true);
    expect(advance(run, 1)).toEqual([]);
  });

  it('a bump goes back to the checkpoint, and scores 1', () => {
    const run = newRun('twos');
    play(run, (w) => (w.mark === 6 ? null : (w.from + w.to) / 2));
    expect(run.part.cleared).toEqual([2, 4]);
    retry(run);
    expect(run.part.time).toBe(0);
    expect(run.part.cleared).toEqual([]);
    expect(run.part.bumps).toBe(1);
    const events = play(run);
    expect(events.filter((e) => e.type === 'part')).toEqual([{ type: 'part', points: 1 }]);
  });

  it('a jump over no cactus is an extra jump and scores 1', () => {
    const run = newRun('twos');
    jump(run);
    const first = [];
    for (let i = 0; i < 40; i++) first.push(...advance(run, DT));
    expect(first.map((e) => e.type)).toEqual(['extra', 'land']);
    const events = play(run);
    expect(events.filter((e) => e.type === 'part')).toEqual([{ type: 'part', points: 1 }]);
  });

  it('a tap in the air does nothing', () => {
    const run = newRun('twos');
    expect(jump(run)).toBe(true);
    expect(jump(run)).toBe(false);
  });

  it('a night part hides its cacti until two bumps', () => {
    const run = newRun('twos');
    play(run);
    nextPart(run);
    expect(run.part.night).toBe(true);
    expect(cactiShown(run.part)).toBe(false);
    for (let i = 0; i < LIFT_AFTER; i++) {
      play(run, () => null);
      retry(run);
    }
    expect(cactiShown(run.part)).toBe(true);
    nextPart(run);
    expect(run.part.bumps).toBe(0);
    expect(cactiShown(run.part)).toBe(true); // the third part of 'twos' is by day
  });

  it('a whole round scores 6 and finishes', () => {
    for (const levelId of Object.keys(LEVELS)) {
      const run = newRun(levelId);
      let events = [];
      do events = events.concat(play(run));
      while (nextPart(run));
      expect(run.score).toBe(TOTAL);
      expect(events.at(-1)).toEqual({ type: 'finished', score: TOTAL });
    }
  });

  it('the jump goes up and comes down', () => {
    const run = newRun('twos');
    expect(height(run)).toBe(0);
    jump(run);
    advance(run, (AIR * LEVELS.twos.beat) / 2);
    expect(height(run)).toBeCloseTo(1, 1);
  });
});
