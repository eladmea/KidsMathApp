import { describe, expect, it } from 'vitest';
import * as en from '../src/content/en/battle';
import * as he from '../src/content/he/battle';
import { GRID, HEARTS, attack, damageOf, findWords, getLevel, hintWord, newBattle, score, shuffleTiles, tilesFor } from '../src/logic/wordBattle';

// A repeatable random number source.
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Spells the hint word and attacks with it.
function playHint(battle, pack, rng) {
  const word = hintWord(battle);
  return attack(battle, tilesFor(battle, word.tiles), pack, rng);
}

describe('word battle packs', () => {
  [
    ['en', en],
    ['he', he],
  ].forEach(([lang, pack]) => {
    it(`${lang}: words are unique, long enough and spelled back from their tiles`, () => {
      expect(new Set(pack.WORDS).size).toBe(pack.WORDS.length);
      pack.WORDS.forEach((word) => {
        expect(pack.toTiles(word).length).toBeGreaterThanOrEqual(pack.MIN_LETTERS);
        expect(pack.spell(pack.toTiles(word))).toBe(word);
      });
    });
  });

  it('Hebrew tiles hold regular letters and power words end in a final letter', () => {
    expect(he.toTiles('מלך')).toEqual(['מ', 'ל', 'כ']);
    expect(he.spell(['ש', 'ע', 'ו', 'נ'])).toBe('שעון');
    expect(he.powerOf('מים')).toBe('ם');
    expect(he.powerOf('סוס')).toBeNull();
    expect(en.powerOf('ship')).toBe('sh');
  });
});

describe('word battle', () => {
  it('always has words to spell in a full grid', () => {
    [en, he].forEach((pack) => {
      for (let seed = 1; seed < 40; seed++) {
        const rng = seeded(seed);
        const battle = newBattle(getLevel('builders'), pack, rng);
        expect(battle.tiles.filter(Boolean)).toHaveLength(GRID);
        for (let turn = 0; turn < 6 && battle.monsterHp > 0 && battle.hearts > 0; turn++) {
          expect(findWords(battle).length).toBeGreaterThan(0);
          playHint(battle, pack, rng);
          expect(battle.tiles.filter(Boolean)).toHaveLength(GRID);
        }
      }
    });
  });

  it('works out the damage: letters, long words, gold, power words and armour', () => {
    const battle = newBattle(getLevel('builders'), en, seeded(3));
    const tile = (letter, kind = 'plain') => ({ id: 0, letter, kind });
    expect(damageOf(battle, [tile('c'), tile('a'), tile('t')], en).damage).toBe(3);
    expect(damageOf(battle, [tile('c'), tile('a'), tile('t', 'gold')], en).damage).toBe(5);
    expect(damageOf(battle, [...'sheep'].map((l) => tile(l)), en)).toMatchObject({ damage: 5 + 3 + 2, power: 'sh' });
    const armoured = newBattle(getLevel('masters'), en, seeded(3));
    expect(damageOf(armoured, [tile('c'), tile('a'), tile('t')], en).damage).toBe(2);
  });

  it('a word hits, is used up, and the monster bonks every few turns', () => {
    const rng = seeded(5);
    const battle = newBattle(getLevel('builders'), en, rng);
    const first = playHint(battle, en, rng);
    expect(first.type).toBe('hit');
    expect(battle.monsterHp).toBe(20 - first.damage);
    expect(battle.used).toEqual([first.word]);
    expect(first.bonk).toBe(false);
    // Not a word: the turn is used.
    const ids = battle.tiles.slice(0, 3).map((t) => t.id);
    const letters = battle.tiles.slice(0, 3).map((t) => t.letter).join('');
    if (!en.WORDS.includes(letters)) {
      // Every 3 turns: the word was turn 1, so turn 2 is quiet and turn 3 bonks.
      const miss = attack(battle, ids, en, rng);
      expect(miss).toMatchObject({ type: 'notWord', bonk: false });
      expect(attack(battle, ids, en, rng)).toMatchObject({ type: 'notWord', bonk: true });
      expect(battle.hearts).toBe(HEARTS - 1);
    }
    expect(attack(battle, ids.slice(0, 2), en, rng).type).toBe('short');
  });

  it('new letters use a turn and keep gold and heart tiles', () => {
    const rng = seeded(9);
    const battle = newBattle(getLevel('builders'), en, rng);
    const special = battle.tiles.filter((t) => t.kind !== 'plain').map((t) => t.id);
    shuffleTiles(battle, rng);
    expect(battle.turns).toBe(1);
    special.forEach((id) => expect(battle.tiles.some((t) => t.id === id)).toBe(true));
  });

  it('can be won by spelling words, and the score is the hearts left', () => {
    [en, he].forEach((pack) => {
      ['builders', 'masters'].forEach((levelId) => {
        const rng = seeded(11);
        const battle = newBattle(getLevel(levelId), pack, rng);
        let result;
        for (let i = 0; i < 40 && battle.monsterHp > 0 && battle.hearts > 0; i++) result = playHint(battle, pack, rng);
        expect(result.type).toBe('won');
        expect(score(battle)).toBe(battle.hearts);
        expect(battle.hearts).toBeGreaterThan(0);
      });
    });
  });
});
