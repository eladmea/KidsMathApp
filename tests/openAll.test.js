// "Open every game" in the grown-ups' Settings: every island stop opens,
// whatever was passed, until it is turned off again.
import { isOpenAll, setOpenAll } from '../src/logic/openAll';
import { isUnlocked, recommendNextSkill } from '../src/logic/progress';
import { getSkill, skillsFor } from '../src/curriculum/skills';
import { stopStatus } from '../src/logic/islandPath';

describe('open every game', () => {
  afterEach(() => setOpenAll(false));

  it('starts off', () => {
    expect(isOpenAll()).toBe(false);
  });

  it('opens a locked skill, and turning it off locks it again', () => {
    const skill = getSkill('math-fling-fort-tables');
    expect(isUnlocked(skill, {})).toBe(false);
    setOpenAll(true);
    expect(isUnlocked(skill, {})).toBe(true);
    setOpenAll(false);
    expect(isUnlocked(skill, {})).toBe(false);
  });

  it('opens every built stop on every island', () => {
    setOpenAll(true);
    ['sprouts', 'explorers', 'builders', 'masters'].forEach((band) =>
      skillsFor({ band }).forEach((skill) => expect(stopStatus(skill, {})).not.toBe('locked'))
    );
  });

  it('keeps the learning order for what to play next', () => {
    setOpenAll(true);
    const math = skillsFor({ subject: 'math', band: 'sprouts' });
    expect(recommendNextSkill(math, {}).id).toBe(math.find((s) => s.prereqs.length === 0).id);
  });

  it('is kept in the browser', () => {
    const kept = new Map();
    globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
    setOpenAll(true);
    expect(globalThis.localStorage.getItem('mathplay2:open-all')).toBe('on');
    setOpenAll(false);
    expect(globalThis.localStorage.getItem('mathplay2:open-all')).toBeNull();
    delete globalThis.localStorage;
  });
});
