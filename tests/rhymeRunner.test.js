import { LEVELS, WAVES, advance, makeWave, makeWaves, newRun, nextWave, progress, setLane, wave } from '../src/logic/rhymeRunner';
import { RHYME_FAMILIES as EN } from '../src/content/en/literacy';
import { RHYME_FAMILIES as HE } from '../src/content/he/literacy';
import { getSkill, SKILLS } from '../src/curriculum/skills';

// A repeatable random generator.
function seeded(seed) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

const rhymes = (families, a, b) => families.some((family) => family.some(([, w]) => w === a) && family.some(([, w]) => w === b));

// Runs the current wave to its end, on `lane`.
function play(run, lane) {
  setLane(run, lane);
  const level = run.level;
  let events = [];
  for (let i = 0; i < 200 && !events.some((e) => e.type === 'catch'); i++) events = advance(run, (level.lead + level.travel) / 100);
  return events.find((e) => e.type === 'catch');
}

describe('Rhyme Runner', () => {
  it('has a skill for each level, on Word Woods', () => {
    const skills = SKILLS.filter((s) => s.screen === 'RhymeRunner');
    expect(skills.map((s) => s.rhymeLevel).sort()).toEqual(Object.keys(LEVELS).sort());
    skills.forEach((s) => expect(s.subject).toBe('literacy'));
    expect(getSkill('lit-rhyme-runner').prereqs).toEqual(['lit-rhymes']);
  });

  [['en', EN], ['he', HE]].forEach(([language, families]) =>
    it(`makes fair waves from the ${language} rhyme families`, () => {
      for (let seed = 1; seed < 40; seed++) {
        Object.values(LEVELS).forEach(({ lanes }) => {
          const waves = makeWaves(families, WAVES, lanes, seeded(seed));
          expect(waves).toHaveLength(WAVES);
          waves.forEach((w, i) => {
            expect(w.options).toHaveLength(lanes);
            expect(w.options[w.answer]).toBe(w.match);
            expect(w.target[1]).not.toBe(w.match[1]);
            expect(rhymes(families, w.target[1], w.match[1])).toBe(true);
            // Only one picture on the paths rhymes.
            w.options.forEach((o, j) => j !== w.answer && expect(rhymes(families, w.target[1], o[1])).toBe(false));
            expect(new Set(w.options.map(([, word]) => word)).size).toBe(lanes);
            if (i) expect(w.family).not.toBe(waves[i - 1].family);
          });
        });
      }
    }),
  );

  it('waits while the pictures are named, then rolls them to the runner', () => {
    const run = newRun('two', EN, seeded(3));
    expect(progress(run)).toBe(0);
    expect(advance(run, run.level.lead + 0.01)).toEqual([{ type: 'roll' }]);
    advance(run, run.level.travel / 2);
    expect(progress(run)).toBeGreaterThan(0.4);
    expect(progress(run)).toBeLessThan(0.6);
  });

  it('catches the picture on the runner’s path; a rhyme is a point', () => {
    const run = newRun('three', EN, seeded(5));
    const { answer } = wave(run);
    expect(play(run, answer)).toEqual({ type: 'catch', correct: true, lane: answer, retry: false });
    expect(run.score).toBe(1);
    expect(setLane(run, (answer + 1) % 3)).toBe(false); // too late to change
    expect(nextWave(run)).toBe(true);
    const next = wave(run);
    expect(play(run, (next.answer + 1) % 3).correct).toBe(false);
    expect(run.score).toBe(1);
  });

  it('brings a missed wave back once at the end, for no point', () => {
    const run = newRun('two', EN, seeded(7));
    const missed = wave(run);
    play(run, 1 - missed.answer);
    nextWave(run);
    for (let i = 1; i < WAVES; i++) {
      play(run, wave(run).answer);
      expect(nextWave(run)).toBe(true);
    }
    const again = wave(run);
    expect(again.retry).toBe(true);
    expect(again.family).toBe(missed.family);
    expect(again.target).toBe(missed.target);
    expect(again.match).toBe(missed.match);
    expect(again.options[again.answer]).toBe(missed.match);
    expect(play(run, again.answer)).toMatchObject({ correct: true, retry: true });
    expect(run.score).toBe(WAVES - 1);
    expect(nextWave(run)).toBe(false);
    expect(run.finished).toBe(true);
  });

  it('a missed retry does not come back again', () => {
    const run = newRun('two', EN, seeded(9));
    for (let i = 0; i < WAVES; i++) {
      play(run, 1 - wave(run).answer);
      nextWave(run);
    }
    expect(run.waves).toHaveLength(WAVES * 2);
    for (let i = 0; i < WAVES; i++) {
      play(run, 1 - wave(run).answer);
      nextWave(run);
    }
    expect(run.finished).toBe(true);
    expect(run.score).toBe(0);
  });

  it('keeps the runner on its paths', () => {
    const run = newRun('three', EN, seeded(2));
    expect(run.lane).toBe(1);
    expect(setLane(run, 9)).toBe(true);
    expect(run.lane).toBe(2);
    expect(setLane(run, -3)).toBe(true);
    expect(run.lane).toBe(0);
    expect(setLane(run, 0)).toBe(false);
    expect(makeWave(EN, 0, 2, seeded(1)).options).toHaveLength(2);
  });
});
