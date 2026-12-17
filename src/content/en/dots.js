// Connect the Dots (scenes/ConnectDotsScene.js): the pictures the dots draw,
// with their names, and how a dot's number or letter is said.
export { ALPHABET } from './literacy';

export const PICTURES = [
  ['🐟', 'fish'], ['🐢', 'turtle'], ['🐘', 'elephant'], ['🐌', 'snail'], ['🐳', 'whale'], ['🦕', 'dinosaur'],
  ['🐦', 'bird'], ['🦆', 'duck'], ['🐤', 'chick'], ['🐷', 'pig'], ['🐱', 'cat'], ['🐶', 'dog'], ['🐰', 'rabbit'],
  ['🦋', 'butterfly'], ['🦊', 'fox'], ['🐸', 'frog'], ['🦉', 'owl'], ['🐧', 'penguin'], ['🐻', 'bear'], ['🦁', 'lion'],
  ['🐮', 'cow'], ['🍎', 'apple'], ['🍐', 'pear'], ['🍓', 'strawberry'], ['🍄', 'mushroom'], ['🌵', 'cactus'], ['🌳', 'tree'],
  ['🏠', 'house'], ['🚀', 'rocket'], ['⛵', 'boat'], ['🚗', 'car'], ['🚌', 'bus'], ['☂️', 'umbrella'], ['❤️', 'heart'],
  ['⭐', 'star'], ['👑', 'crown'], ['🍦', 'ice cream'], ['🎁', 'present'],
];

export const say = {
  dots: {
    number: ({ number }) => String(number),
    letter: ({ letter }) => `${letter.toUpperCase()}!`,
    picture: ({ name }) => `${name[0].toUpperCase()}${name.slice(1)}!`,
  },
};
