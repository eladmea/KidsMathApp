import { describe, expect, it } from 'vitest';
import { GAPS, HELP_AFTER, LEVELS, allValues, floorAt, makeGap, newQuest, picksNow, respawn, step } from '../src/logic/jumpQuest';

const DT = 1 / 60;
const seeded = (seed = 1) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

// A player that knows the course: runs right, jumps pits, rides ferries and
// jumps onto a chosen platform in each gap (`choose(gap)` returns the value).
function autopilot(quest, choose = (gap) => gap.answer) {
  const p = quest.player;
  const { pits, floors } = quest.course;
  const pit = pits.filter((q) => !q.filled && q.x + q.w > p.x - 30).sort((a, b) => a.x - b.x)[0];
  const grounded = p.on !== null;
  if (!pit) return { right: true };
  if (pit.kind === 'gap') {
    const gap = quest.course.gaps[pit.gap];
    const value = choose(gap);
    const target = picksNow(quest, gap.index).find((f) => f.value === value && !f.cracked);
    if (!target) return { right: true };
    const centre = target.x + target.w / 2;
    if (grounded && floors[p.on].kind === 'pick') return {};
    if (grounded) return { right: true, jump: p.x >= pit.x - 15 };
    return { right: p.x < centre - 8, left: p.x > centre + 30 };
  }
  if (pit.kind === 'pit') return { right: true, jump: grounded && p.x >= pit.x - 30 };
  // A ferry: wait at the edge for it, ride it over, step off.
  const ferry = floors.find((f) => f.kind === 'ferry' && f.x >= pit.x && f.x < pit.x + pit.w);
  const at = floorAt(ferry, quest.time);
  if (grounded && p.on === ferry.id) return { right: at.x + ferry.w >= pit.x + pit.w - 10 };
  if (p.x < pit.x - 30) return { right: true };
  return { right: at.x <= pit.x + 30 };
}

function play(quest, choose, seconds = 240) {
  const all = [];
  for (let i = 0; i < seconds * 60 && !quest.finished; i++) {
    const events = step(quest, autopilot(quest, choose), DT);
    all.push(...events);
    if (quest.player.fallen) {
      // respawn as the scene does
      respawn(quest);
    }
  }
  return all;
}

describe('Jump Quest', () => {
  it('builds a gap with three stones, the missing number, one after, and three choices', () => {
    const gap = makeGap({ step: 10, starts: [30] }, seeded(3));
    expect(gap.before).toEqual([30, 40, 50]);
    expect(gap.answer).toBe(60);
    expect(gap.after).toBe(70);
    expect(gap.choices).toHaveLength(3);
    expect(new Set(gap.choices).size).toBe(3);
    expect(gap.choices).toContain(60);
  });

  it('builds a course with four gaps, flags and stars', () => {
    const quest = newQuest('ones', seeded(2));
    expect(quest.course.gaps).toHaveLength(GAPS);
    expect(quest.course.flags.length).toBe(1 + 2 * GAPS);
    expect(quest.course.stars.length).toBeGreaterThan(10);
    quest.course.floors.forEach((f, i) => expect(f.id).toBe(i));
  });

  it('every answer of a level can be said', () => {
    expect(allValues(LEVELS.ones)).toContain(4);
    expect(allValues(LEVELS.ones).every((n) => n <= 20)).toBe(true);
    expect(allValues(LEVELS.tens)).toEqual(expect.arrayContaining([8, 60, 80, 32]));
  });

  it('stands still on the ground, and runs and jumps', () => {
    const quest = newQuest('ones', seeded(1));
    step(quest, {}, 0.5);
    expect(quest.player.y).toBe(0);
    const x = quest.player.x;
    step(quest, { right: true }, 0.25);
    expect(quest.player.x).toBeCloseTo(x + 100, 0);
    const events = step(quest, { jump: true }, 0.2);
    expect(events.map((e) => e.type)).toContain('jump');
    expect(quest.player.y).toBeLessThan(-100);
    step(quest, {}, 0.8);
    expect(quest.player.y).toBe(0);
  });

  it('can not jump over a number gap', () => {
    const quest = newQuest('ones', seeded(1));
    const gap = quest.course.gaps[0];
    // Take off at the very edge with everything gone from the gap.
    quest.course.floors.forEach((f) => {
      if (f.kind === 'pick') f.gone = true;
    });
    quest.player.x = gap.x - 1;
    step(quest, { right: true, jump: true }, DT);
    const events = [];
    for (let i = 0; i < 120 && !quest.player.fallen; i++) events.push(...step(quest, { right: true }, DT));
    expect(events.find((e) => e.type === 'fall').pit.kind).toBe('gap');
  });

  it('plays a whole course right first time: every gap scores', () => {
    ['ones', 'tens'].forEach((level, n) => {
      const quest = newQuest(level, seeded(5 + n));
      const events = play(quest);
      expect(quest.finished).toBe(true);
      expect(quest.score).toBe(GAPS);
      expect(events.filter((e) => e.type === 'right')).toHaveLength(GAPS);
      expect(events.filter((e) => e.type === 'fall')).toHaveLength(0);
      expect(quest.stars).toBeGreaterThan(0);
    });
  });

  it('a wrong platform cracks, drops the runner back to the flag, and is gone', () => {
    const quest = newQuest('ones', seeded(9));
    const first = quest.course.gaps[0];
    const wrongValue = first.choices.find((v) => v !== first.answer);
    let tried = false;
    const events = play(quest, (gap) => {
      if (gap.index === 0 && !tried && gap.tries === 0) return wrongValue;
      tried = true;
      return gap.answer;
    });
    const types = events.map((e) => e.type);
    expect(types.indexOf('wrong')).toBeLessThan(types.indexOf('drop'));
    expect(types.indexOf('drop')).toBeLessThan(types.indexOf('fall'));
    expect(first.tries).toBe(1);
    expect(first.firstTry).toBe(false);
    expect(quest.course.floors.find((f) => f.kind === 'pick' && f.value === wrongValue && f.gap === 0).gone).toBe(true);
    expect(quest.finished).toBe(true);
    expect(quest.score).toBe(GAPS - 1);
  });

  it('a pit fallen into twice gets a plank', () => {
    const quest = newQuest('ones', seeded(4));
    const pit = quest.course.pits[0];
    const events = [];
    for (let n = 0; n < HELP_AFTER; n++) {
      quest.player.x = pit.x + pit.w / 2;
      quest.player.on = null;
      for (let i = 0; i < 60 && !quest.player.fallen; i++) events.push(...step(quest, {}, DT));
      respawn(quest);
    }
    expect(events.filter((e) => e.type === 'fall')).toHaveLength(HELP_AFTER);
    expect(events.find((e) => e.type === 'help').pit).toBe(pit);
    // Now the runner walks over it.
    quest.player.x = pit.x - 40;
    for (let i = 0; i < 90; i++) step(quest, { right: true }, DT);
    expect(quest.player.fallen).toBe(false);
    expect(quest.player.x).toBeGreaterThan(pit.x + pit.w);
  });

  it('a gap fallen into twice stops its platforms bobbing', () => {
    const quest = newQuest('ones', seeded(4));
    const pit = quest.course.pits.find((p) => p.kind === 'gap');
    const events = [];
    for (let n = 0; n < HELP_AFTER; n++) {
      quest.player.x = pit.x + pit.w / 2;
      quest.player.y = 100;
      quest.player.on = null;
      for (let i = 0; i < 60 && !quest.player.fallen; i++) events.push(...step(quest, {}, DT));
      respawn(quest);
    }
    expect(events.find((e) => e.type === 'calm').gap.index).toBe(pit.gap);
    const before = picksNow(quest, pit.gap).map((f) => f.y);
    step(quest, {}, 0.5);
    expect(picksNow(quest, pit.gap).map((f) => f.y)).toEqual(before);
  });

  it('collecting stars counts them', () => {
    const quest = newQuest('tens', seeded(8));
    const events = play(quest);
    const stars = events.filter((e) => e.type === 'star');
    expect(stars.map((e) => e.count)).toEqual(stars.map((_, i) => i + 1));
  });
});
