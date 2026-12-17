// Connect the Dots (scenes/ConnectDotsScene.js): the pictures the dots draw,
// with their names, and how a dot's number or letter is said.
import { soundSpeech } from './literacy';

export { ALPHABET } from './literacy';

export const PICTURES = [
  ['🐟', 'דג'], ['🐢', 'צב'], ['🐘', 'פיל'], ['🐌', 'חילזון'], ['🐳', 'לווייתן'], ['🦕', 'דינוזאור'],
  ['🐦', 'ציפור'], ['🦆', 'ברווז'], ['🐤', 'אפרוח'], ['🐷', 'חזיר'], ['🐱', 'חתול'], ['🐶', 'כלב'], ['🐰', 'ארנב'],
  ['🦋', 'פרפר'], ['🦊', 'שועל'], ['🐸', 'צפרדע'], ['🦉', 'ינשוף'], ['🐧', 'פינגווין'], ['🐻', 'דוב'], ['🦁', 'אריה'],
  ['🐮', 'פרה'], ['🍎', 'תפוח'], ['🍐', 'אגס'], ['🍓', 'תות'], ['🍄', 'פטרייה'], ['🌵', 'קקטוס'], ['🌳', 'עץ'],
  ['🏠', 'בית'], ['🚀', 'טיל'], ['⛵', 'סירה'], ['🚗', 'מכונית'], ['🚌', 'אוטובוס'], ['☂️', 'מטרייה'], ['❤️', 'לב'],
  ['⭐', 'כוכב'], ['👑', 'כתר'], ['🍦', 'גלידה'], ['🎁', 'מתנה'],
];

export const say = {
  dots: {
    number: ({ number }) => String(number),
    letter: ({ letter }) => soundSpeech(letter),
    picture: ({ name }) => `${name}!`,
  },
};
