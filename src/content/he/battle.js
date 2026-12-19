// Word Battle (scenes/WordBattleScene.js): the words a child can spell to
// attack the monster, which words are "power words", and how a word is said.
// Every word here is recorded, so the voice reads each attack.
// Tiles hold the regular letters; a word's last letter is shown in its final
// form (כ → ך), and a word ending in a final letter is a power word.

// The shortest word that counts.
export const MIN_LETTERS = 2;

// Short everyday words, written without niqqud.
// prettier-ignore
export const WORDS = [
  'דג', 'גל', 'סל', 'יד', 'לב', 'נר', 'הר', 'עץ', 'ים', 'שן', 'חץ', 'כף', 'אש', 'גן', 'תה', 'עט', 'אף', 'פה',
  'חם', 'קר', 'אח', 'דף', 'רץ', 'שר',
  'אבא', 'אמא', 'פיל', 'סוס', 'תות', 'בית', 'גזר', 'דלי', 'ספר', 'דבש', 'נחש', 'ירח', 'פרח', 'זית', 'רגל', 'מים',
  'מיץ', 'חוף', 'מלך', 'דרך', 'שמש', 'ילד', 'לחם', 'חלב', 'גשם', 'שיר', 'כלב', 'דוב', 'זאב', 'פרה', 'ברז', 'כסא',
  'שלג', 'חול', 'אור', 'ענן', 'עין', 'ראש', 'פנס', 'כתר', 'חבל', 'גמל', 'קוף', 'נמר', 'נעל', 'גרב', 'צבע', 'מחק',
  'תיק', 'לבן', 'קטן', 'טוב', 'יפה', 'ישן', 'יום', 'ערב', 'חבר', 'סבא', 'דוד', 'ילדה', 'גדי',
  'כדור', 'חתול', 'ארנב', 'אוזן', 'עכבר', 'תפוח', 'בננה', 'בלון', 'שעון', 'חלון', 'אריה', 'מטוס', 'רכבת', 'סירה',
  'מיטה', 'כובע', 'עוגה', 'פיצה', 'ביצה', 'כיתה', 'מורה', 'גינה', 'כוכב', 'ירוק', 'אדום', 'כחול', 'צהוב', 'שחור',
  'גדול', 'אוכל', 'שותה', 'קורא', 'כותב', 'משחק', 'לילה', 'בוקר', 'אחות', 'סבתא', 'פרפר', 'נמלה', 'כריש', 'שועל',
  'ענבים', 'לימון', 'ינשוף', 'ציפור', 'שולחן', 'חולצה', 'גלידה', 'גבינה', 'תינוק', 'משפחה', 'דבורה', 'ברווז',
  'קיפוד', 'צפרדע', 'תרנגול', 'עיפרון', 'מלפפון',
];

const FINALS = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const TO_FINAL = Object.fromEntries(Object.entries(FINALS).map(([final, regular]) => [regular, final]));

// The tiles that spell a word: its letters, with final letters as their
// regular twins (ם → מ).
export const toTiles = (word) => [...word].map((letter) => FINALS[letter] || letter);

// A word from its tiles, to show: the last letter in its final form.
export function spell(letters) {
  if (letters.length < 2) return letters.join('');
  const last = letters[letters.length - 1];
  return letters.slice(0, -1).join('') + (TO_FINAL[last] || last);
}

// A word that ends in a final letter is a power word.
export const powerOf = (word) => (FINALS[word[word.length - 1]] ? word[word.length - 1] : null);

export const say = {
  battle: {
    word: ({ word }) => `${word}!`,
  },
};
