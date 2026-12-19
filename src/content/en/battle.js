// Word Battle (scenes/WordBattleScene.js): the words a child can spell to
// attack the monster, which words are "power words", and how a word is said.
// Every word here is recorded, so the voice reads each attack.

// The shortest word that counts.
export const MIN_LETTERS = 3;

// Short words children know, many with letter pairs (sh, ch, th, ee, oo...).
// prettier-ignore
export const WORDS = [
  'cat', 'dog', 'sun', 'pig', 'hat', 'bus', 'fox', 'bed', 'bug', 'box', 'web', 'van', 'map', 'pen', 'bat', 'rat',
  'log', 'cup', 'hen', 'egg', 'leg', 'arm', 'ant', 'bee', 'cow', 'owl', 'jam', 'mud', 'nut', 'pot', 'top', 'toy',
  'zoo', 'car', 'bag', 'sad', 'mad', 'fun', 'run', 'hop', 'sit', 'dig', 'hug', 'big', 'red', 'yes', 'ten', 'six',
  'fan', 'fin', 'hot', 'jet', 'kid', 'lip', 'mop', 'net', 'pan', 'pet', 'rug', 'tub', 'wet', 'win', 'zip', 'ice',
  'pie', 'sea', 'day', 'tea', 'eye', 'ear', 'fly', 'sky', 'cap', 'den', 'fat', 'gum', 'hit', 'kit', 'lid', 'man',
  'nap', 'pin', 'sat', 'tag', 'tin', 'tip', 'wig', 'yak',
  'ship', 'fish', 'dish', 'bath', 'duck', 'sock', 'bell', 'tree', 'moon', 'book', 'rain', 'boat', 'star', 'shop',
  'shed', 'shoe', 'chin', 'chip', 'chop', 'much', 'rich', 'such', 'that', 'this', 'then', 'with', 'moth', 'math',
  'path', 'cake', 'lake', 'make', 'game', 'name', 'home', 'bone', 'rope', 'nose', 'kite', 'bike', 'five', 'nine',
  'like', 'time', 'ride', 'cool', 'food', 'good', 'look', 'foot', 'feet', 'seed', 'meet', 'keep', 'jump', 'milk',
  'hand', 'sand', 'frog', 'flag', 'clap', 'drum', 'desk', 'nest', 'best', 'fast', 'lamp', 'tent', 'wind', 'wall',
  'ball', 'doll', 'hill', 'tall', 'king', 'ring', 'song', 'sing', 'wing', 'park', 'farm', 'card', 'yard', 'coat',
  'road', 'soap', 'goat', 'leaf', 'sail', 'tail', 'snow', 'bird', 'corn', 'fork', 'door', 'back', 'neck', 'kick',
  'rock', 'pick', 'lock', 'luck', 'deep', 'bark', 'shut', 'wish', 'cash', 'rash', 'each',
  'chick', 'sheep', 'shell', 'shark', 'chair', 'teeth', 'three', 'thumb', 'think', 'brush', 'crash', 'fresh',
  'catch', 'watch', 'lunch', 'bunch', 'beach', 'peach', 'teach', 'queen', 'green', 'sleep', 'sweet', 'smile',
  'snake', 'plant', 'train', 'trick', 'truck', 'clock', 'black', 'stick', 'start', 'party', 'apple', 'happy',
  'tiger', 'zebra', 'horse', 'house', 'mouse', 'water', 'spoon', 'sheet', 'cheek', 'shoot', 'tooth',
  'cheese', 'school', 'splash', 'rocket', 'rabbit', 'garden', 'monkey', 'basket', 'kitten', 'flower', 'orange',
  'pirate', 'friend', 'chicken', 'teacher',
];

// Letter pairs that make a "power word" (worth more).
const PAIRS = ['sh', 'ch', 'th', 'ck', 'ee', 'oo', 'ai', 'oa', 'ar', 'll'];

// The tiles that spell a word, one letter each.
export const toTiles = (word) => word.split('');

// A word from its tiles, to show.
export const spell = (letters) => letters.join('');

// The letter pair that makes it a power word, if any.
export const powerOf = (word) => PAIRS.find((pair) => word.includes(pair)) || null;

export const say = {
  battle: {
    word: ({ word }) => `${word[0].toUpperCase()}${word.slice(1)}!`,
  },
};
