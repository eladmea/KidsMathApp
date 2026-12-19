// Word Battle (ages 7-10): a turn-based battle against a friendly monster.
// The attacks are words spelled from a 4 x 4 grid of letter tiles. A longer
// word hits harder, a gold tile adds 2, and a power word (a letter pair such
// as sh, or a Hebrew final letter) adds 2. A heart tile in a word brings a
// heart back. Every few turns the monster bonks back and a heart is lost.
// Something that isn't a word, or new letters, also uses up a turn.
// The older children's monster wears armour: each hit does 1 less.
//
// The words come from the language's battle pack (content/<lang>/battle.js):
//   { WORDS, MIN_LETTERS, toTiles(word), spell(letters), powerOf(word) }.

export const GRID = 16;
export const HEARTS = 5;
export const GOLD_BONUS = 2;
export const POWER_BONUS = 2;
// How many words the grid must always hold.
const FINDABLE = 3;
const GOLD_CHANCE = 0.12;
const HEART_CHANCE = 0.08;

export const LEVELS = {
  builders: { monsterHp: 20, every: 3, armor: 0 },
  masters: { monsterHp: 30, every: 3, armor: 1 },
};

export function getLevel(levelId) {
  return LEVELS[levelId] || LEVELS.builders;
}

const pickFrom = (list, rng) => list[Math.floor(rng() * list.length)];

// Extra points for a long word.
export const lengthBonus = (count) => (count >= 6 ? 5 : count === 5 ? 3 : count === 4 ? 1 : 0);

// The dictionary: each word with its tiles.
export function dictionary(pack) {
  return pack.WORDS.map((word) => ({ word, tiles: pack.toTiles(word) }));
}

// Every tile letter, as often as the words use it (common letters come up more).
function letterBag(words) {
  return words.flatMap((w) => w.tiles);
}

const countLetters = (letters) => letters.reduce((counts, l) => counts.set(l, (counts.get(l) || 0) + 1), new Map());

// Can these tiles' letters spell the word?
export function canSpell(tiles, wordTiles) {
  const have = countLetters(tiles.map((t) => t.letter));
  return [...countLetters(wordTiles)].every(([letter, need]) => (have.get(letter) || 0) >= need);
}

// The words (not used yet) the grid can spell, longest first.
export function findWords(battle) {
  return battle.words.filter((w) => w.tiles.length >= battle.minLetters && !battle.used.includes(w.word) && canSpell(battle.tiles, w.tiles)).sort((a, b) => b.tiles.length - a.tiles.length);
}

function newTile(battle, letter, rng) {
  const special = rng();
  const hasHeart = battle.tiles.some((t) => t && t.kind === 'heart');
  const kind = special < GOLD_CHANCE ? 'gold' : special < GOLD_CHANCE + HEART_CHANCE && !hasHeart ? 'heart' : 'plain';
  battle.nextId += 1;
  return { id: battle.nextId, letter, kind };
}

// Fills the empty places (null) with new tiles. If the grid then holds too
// few words, a word's letters go into the new places, so there is always
// something to spell.
export function refill(battle, rng = Math.random) {
  const empty = battle.tiles.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return battle;
  empty.forEach((i) => (battle.tiles[i] = newTile(battle, pickFrom(battle.bag, rng), rng)));
  if (findWords(battle).length >= FINDABLE) return battle;
  // Seed a word that fits in the new places, with the rest of the grid's help.
  const words = battle.words.filter((w) => w.tiles.length >= battle.minLetters && w.tiles.length <= empty.length + 2 && !battle.used.includes(w.word));
  for (let tries = 0; words.length && tries < 40 && findWords(battle).length < FINDABLE; tries++) {
    const word = pickFrom(words, rng);
    const keep = battle.tiles.filter((_, i) => !empty.includes(i));
    const have = countLetters(keep.map((t) => t.letter));
    const missing = [];
    word.tiles.forEach((letter) => {
      if ((have.get(letter) || 0) > 0) have.set(letter, have.get(letter) - 1);
      else missing.push(letter);
    });
    if (missing.length > empty.length) continue;
    const order = [...empty].sort(() => rng() - 0.5);
    missing.forEach((letter, k) => (battle.tiles[order[k]].letter = letter));
  }
  return battle;
}

export function newBattle(level, pack, rng = Math.random) {
  const words = dictionary(pack);
  const battle = {
    level,
    words,
    bag: letterBag(words),
    minLetters: pack.MIN_LETTERS || 3,
    tiles: Array(GRID).fill(null),
    nextId: 0,
    monsterHp: level.monsterHp,
    maxHp: level.monsterHp,
    hearts: HEARTS,
    countdown: level.every,
    turns: 0,
    used: [],
    hits: 0,
  };
  return refill(battle, rng);
}

// What a word from these tiles would do: { damage, gold, power, heal }.
export function damageOf(battle, picked, pack) {
  const letters = picked.map((t) => t.letter);
  const word = pack.spell(letters);
  const gold = picked.filter((t) => t.kind === 'gold').length;
  const power = pack.powerOf(word);
  const raw = letters.length + lengthBonus(letters.length) + gold * GOLD_BONUS + (power ? POWER_BONUS : 0);
  return { word, damage: Math.max(1, raw - battle.level.armor), gold, power, heal: picked.some((t) => t.kind === 'heart') };
}

// The monster's turn after each of the child's: every `every` turns it bonks.
function monsterTurn(battle) {
  battle.turns += 1;
  battle.countdown -= 1;
  if (battle.countdown > 0) return false;
  battle.countdown = battle.level.every;
  battle.hearts = Math.max(0, battle.hearts - 1);
  battle.hits += 1;
  return true;
}

// Attacks with the picked tiles (ids, in order). Returns one of:
//   { type: 'short' }                      too few letters (no turn used)
//   { type: 'used', word }                 already used this battle (no turn used)
//   { type: 'notWord', word, bonk }        not in the word list (a turn used)
//   { type: 'hit', word, damage, gold, power, heal, healed, bonk }
//   { type: 'won', ...same }               the monster is out of energy
// `bonk` is true when the monster then hit back; `lost` when out of hearts.
export function attack(battle, ids, pack, rng = Math.random) {
  const picked = ids.map((id) => battle.tiles.find((t) => t && t.id === id)).filter(Boolean);
  if (picked.length < battle.minLetters) return { type: 'short' };
  const result = damageOf(battle, picked, pack);
  const letters = picked.map((t) => t.letter).join('|');
  const entry = battle.words.find((w) => w.tiles.join('|') === letters);
  if (entry && battle.used.includes(entry.word)) return { type: 'used', word: entry.word };
  if (!entry) {
    const bonk = monsterTurn(battle);
    return { type: 'notWord', word: result.word, bonk, lost: battle.hearts === 0 };
  }
  battle.used.push(entry.word);
  battle.monsterHp = Math.max(0, battle.monsterHp - result.damage);
  const healed = result.heal && battle.hearts < HEARTS;
  if (healed) battle.hearts += 1;
  battle.tiles = battle.tiles.map((t) => (t && ids.includes(t.id) ? null : t));
  refill(battle, rng);
  if (battle.monsterHp === 0) return { type: 'won', ...result, word: entry.word, healed, bonk: false, lost: false };
  const bonk = monsterTurn(battle);
  return { type: 'hit', ...result, word: entry.word, healed, bonk, lost: battle.hearts === 0 };
}

// New letters for the whole grid (gold and heart tiles stay); uses a turn.
export function shuffleTiles(battle, rng = Math.random) {
  battle.tiles = battle.tiles.map((t) => (t && t.kind === 'plain' ? null : t));
  refill(battle, rng);
  const bonk = monsterTurn(battle);
  return { bonk, lost: battle.hearts === 0 };
}

export const done = (battle) => battle.monsterHp === 0 || battle.hearts === 0;

// The round's score: the hearts left after a win (out of HEARTS), 0 after a loss.
export const score = (battle) => (battle.monsterHp === 0 ? battle.hearts : 0);

// The best word to show as a hint: the longest one not used yet.
export function hintWord(battle) {
  return findWords(battle)[0] || null;
}

// The tiles (ids) that spell a word, gold ones first.
export function tilesFor(battle, wordTiles) {
  const free = [...battle.tiles].filter(Boolean).sort((a, b) => (b.kind === 'gold') - (a.kind === 'gold'));
  return wordTiles.map((letter) => {
    const i = free.findIndex((t) => t.letter === letter);
    return i < 0 ? null : free.splice(i, 1)[0].id;
  });
}

// Every line the game says for the words: one per word.
export function allWords(pack) {
  return [...pack.WORDS];
}
