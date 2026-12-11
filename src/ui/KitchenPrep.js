import Phaser from 'phaser';
import { art } from './Art';
import { popIn } from './Juice';
import { texture } from '../services/assets';

// What the prep station shows while a child works (KitchenScene, step 4):
// grating, cracking an egg, cutting, and stirring a bowl. Each draws over the
// step's own picture (`focus`, the ingredient or the bowl, which keeps the
// taps), and hands every object it makes to `own`, so they go when the step
// ends (destroying one twice does nothing). Pictures are in src/assets/images/kitchen/ (made with ComfyUI); a
// missing one falls back to plain shapes.

// Each ingredient as one colour: its shreds, and its part of a bowl's mix.
const FOOD_COLORS = {
  flour: 0xf3e9d2,
  wholeFlour: 0xd9b98a,
  oats: 0xe3cc9a,
  cornflour: 0xf6f1e4,
  bakingPowder: 0xf7f4ec,
  bakingSoda: 0xf7f4ec,
  milk: 0xfdfcf4,
  yogurt: 0xfbf8ee,
  egg: 0xf5b82e,
  honey: 0xe7a321,
  oil: 0xf2d264,
  oliveOil: 0xc9c25a,
  coconutOil: 0xf7f2dc,
  banana: 0xf4e07a,
  carrot: 0xf07f1c,
  zucchini: 0x8cc152,
  onion: 0xf1ecd8,
  garlic: 0xf4efdc,
  cinnamon: 0xa0522d,
  vanilla: 0x6b4226,
  strawberries: 0xe4364d,
  parsley: 0x3f9b3a,
  turkey: 0xf0b3a4,
  chicken: 0xf2b8a8,
  soySauce: 0x5a3a22,
  ketchup: 0xd8312b,
};
export const foodColor = (key) => (key in FOOD_COLORS ? FOOD_COLORS[key] : 0xe9d8b4);

function lerpColor(from, to, t) {
  const a = Phaser.Display.Color.IntegerToColor(from);
  const b = Phaser.Display.Color.IntegerToColor(to);
  const mixed = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 100, Math.round(Math.max(0, Math.min(1, t)) * 100));
  return Phaser.Display.Color.GetColor(mixed.r, mixed.g, mixed.b);
}

function averageColor(colors) {
  const parts = colors.map((c) => Phaser.Display.Color.IntegerToColor(c));
  const mean = (channel) => Math.round(parts.reduce((sum, p) => sum + p[channel], 0) / parts.length);
  return Phaser.Display.Color.GetColor(mean('r'), mean('g'), mean('b'));
}

// A picture, or nothing when it isn't there.
const picture = (scene, x, y, key, size) => (texture(scene, key) ? art(scene, x, y, { key, size }) : null);

// Two copies of a picture, cut down its middle: the left and right halves.
function halves(scene, image) {
  const make = (left) => {
    const half = scene.add.image(image.x, image.y, image.texture.key, image.frame.name).setScale(image.scaleX, image.scaleY).setAngle(image.angle).setDepth(image.depth + 1);
    const { width, height } = half.frame;
    return left ? half.setCrop(0, 0, width / 2, height) : half.setCrop(width / 2, 0, width / 2, height);
  };
  return image.texture ? [make(true), make(false)] : [];
}

// ---- grating ----
// The ingredient rubs up and down a grater with the child's finger, gets
// shorter, and shreds fall into a heap that grows in front of the grater.
// Returns { rub(x, y, progress) }.
export function grating(scene, focus, ingredient, own) {
  const { x, y } = focus;
  const grater = own(art(scene, x + 50, y - 10, { key: 'kitchen/grater', size: 240 }).setDepth(2));
  const full = focus.scale;
  // The ingredient leans on the grater's face, tip down towards it (the
  // pictures lie tip down-left, so it is flipped).
  if (focus.setFlipX) focus.setFlipX(true);
  focus.setPosition(x - 20, y - 40).setAngle(-10).setScale(full * 0.85).setDepth(3);
  const color = foodColor(ingredient.key);
  const heapAt = { x: x + 50, y: y + 118 };
  const heap = own(picture(scene, heapAt.x, heapAt.y, `kitchen/food/${ingredient.key}Grated`, 130) || scene.add.ellipse(heapAt.x, heapAt.y, 130, 44, color));
  const heapScale = heap.scale;
  heap.setDepth(4).setScale(heapScale * 0.05);
  let sinceShred = 0;
  let last = null;
  return {
    rub(px, py, progress) {
      // Up and down the grater's face, as high as the finger.
      focus.y = Phaser.Math.Clamp(py, y - 120, y + 20);
      focus.setScale(full * 0.85 * (1 - 0.55 * progress));
      heap.setScale(heapScale * (0.05 + 0.95 * progress));
      if (last) sinceShred += Math.hypot(px - last.x, py - last.y);
      last = { x: px, y: py };
      if (sinceShred < 45) return;
      sinceShred = 0;
      const shred = scene.add
        .rectangle(grater.x + Phaser.Math.Between(-35, 35), y + 40, 5, 18, color)
        .setRounded(2)
        .setAngle(Phaser.Math.Between(-40, 40))
        .setDepth(5);
      scene.tweens.add({
        targets: shred,
        x: heapAt.x + Phaser.Math.Between(-45, 45),
        y: heapAt.y - 6,
        angle: shred.angle + Phaser.Math.Between(-90, 90),
        alpha: 0.3,
        duration: 420,
        ease: 'Quad.easeIn',
        onComplete: () => shred.destroy(),
      });
    },
  };
}

// ---- cracking an egg ----
// One tap: the egg knocks, its shell falls apart in two halves, and the raw
// egg drops into its place in the row below and spreads out.
export function crackEgg(scene, egg, result, own, { more }) {
  const { x, y } = egg;
  const shell = picture(scene, x, y + 10, 'kitchen/eggShell', 140);
  const parts = (shell ? halves(scene, shell.setDepth(10)) : []).map(own);
  if (shell) shell.destroy();
  parts.forEach((part, i) => {
    const side = i === 0 ? -1 : 1;
    scene.tweens.add({ targets: part, x: x + side * 90, y: y + 70, angle: side * 40, alpha: 0, duration: 650, ease: 'Quad.easeIn', onComplete: () => part.destroy() });
  });
  const raw = own(art(scene, x, y + 20, { key: 'kitchen/food/eggCracked', emoji: '🍳', size: 110 }).setDepth(11));
  egg.setAlpha(0.02);
  scene.tweens.add({
    targets: raw,
    x: result.x,
    y: result.y,
    scale: result.scale,
    duration: 380,
    delay: 120,
    ease: 'Quad.easeIn',
    onComplete: () => {
      raw.destroy();
      if (!result.active) return;
      result.setAlpha(1);
      // Splat: it spreads out as it lands.
      const flat = result.scale;
      result.setScale(flat * 0.8, flat * 0.5);
      scene.tweens.add({ targets: result, scaleX: flat, scaleY: flat, duration: 260, ease: 'Back.easeOut' });
    },
  });
  if (more) {
    scene.time.delayedCall(420, () => {
      if (!egg.active) return;
      egg.setAlpha(1);
      popIn(scene, egg);
    });
  }
}

// ---- cutting ----
// One tap: the knife comes down through the ingredient, it falls apart in
// two halves, the knife chops twice more, and the chopped pieces go to
// their place in the row below.
export function cut(scene, focus, result, ingredient, own, { more }) {
  const { x, y } = focus;
  const top = y - focus.displayHeight / 2;
  const knife = own(art(scene, x + 30, top - 40, { key: 'kitchen/knife', size: 170 }).setDepth(12).setAngle(-10));
  const parts = halves(scene, focus).map(own);
  focus.setAlpha(0.02);
  const chop = (delay, depth) =>
    scene.tweens.add({ targets: knife, y: top + depth, duration: 120, delay, yoyo: true, ease: 'Quad.easeIn' });
  chop(0, focus.displayHeight * 0.75);
  parts.forEach((part, i) => {
    const side = i === 0 ? -1 : 1;
    scene.tweens.add({ targets: part, x: x + side * 40, angle: side * 12, duration: 260, delay: 130, ease: 'Back.easeOut' });
  });
  chop(420, focus.displayHeight * 0.6);
  chop(640, focus.displayHeight * 0.6);
  const pieces = own(art(scene, x, y + 20, { key: `kitchen/food/${ingredient.key}Chopped`, emoji: ingredient.emoji, size: 130 }).setDepth(11).setAlpha(0));
  scene.time.delayedCall(900, () => {
    knife.destroy();
    parts.forEach((part) => part.destroy());
    if (!pieces.active) return;
    pieces.setAlpha(1);
    popIn(scene, pieces);
    scene.tweens.add({
      targets: pieces,
      x: result.x,
      y: result.y,
      scale: result.scale,
      duration: 340,
      delay: 300,
      ease: 'Quad.easeIn',
      onComplete: () => {
        pieces.destroy();
        if (!result.active) return;
        result.setAlpha(1);
        popIn(scene, result);
      },
    });
    if (more && focus.active) {
      focus.setAlpha(1);
      popIn(scene, focus);
    }
  });
}

// How long cut() takes, so the step waits for the pieces to land.
export const CUT_MS = 1600;

// ---- stirring a bowl ----
const TOOLS = {
  spoon: { key: 'kitchen/spoon', size: 110, origin: [0.5, 0.85], angle: 20 },
  whisk: { key: 'kitchen/whisk', size: 120, origin: [0.72, 0.22], angle: 200 },
};

// The bowl's top shows what is in it, in blobs of each ingredient's colour.
// A spoon (or a whisk) follows the finger round the bowl; the blobs turn
// with it and blend into one colour as the stirring goes on.
// `keys`: the ingredients in the bowl. Returns { stir(x, y, progress) }.
// `area`: the rubbing area { left, top, width, height }.
export function mixing(scene, bowl, keys, own, { tool = 'spoon', area }) {
  const size = bowl.displayWidth;
  // The bowl picture's opening (measured on kitchen/bowl): its middle is
  // 18% of the picture above the middle, 80% wide and 20% high.
  const cx = bowl.x;
  const cy = bowl.y - size * 0.18;
  const w = size * 0.76;
  const h = size * 0.19;
  const colors = keys.length ? keys.map(foodColor) : [0xe9d8b4];
  const mixed = averageColor(colors);
  const depth = bowl.depth + 1;
  const base = own(scene.add.ellipse(cx, cy, w, h, lerpColor(colors[0], mixed, 0.4)).setDepth(depth));
  const blobs = [];
  colors.forEach((color, i) => {
    [0, 1].forEach((j) => {
      const blob = own(scene.add.ellipse(cx, cy, w * 0.2, h * 0.42, color).setDepth(depth + 1));
      blobs.push({ blob, color, angle: ((i * 2 + j) / (colors.length * 2)) * Math.PI * 2, radius: j ? 0.55 : 0.3 });
    });
  });
  const place = (spin, progress) =>
    blobs.forEach(({ blob, color, angle, radius }) => {
      const a = angle + spin * (radius > 0.4 ? 1 : 1.6);
      blob.setPosition(cx + Math.cos(a) * radius * (w / 2), cy + Math.sin(a) * radius * (h / 2));
      blob.setFillStyle(lerpColor(color, mixed, progress));
      blob.setScale(1 - 0.35 * progress);
    });
  place(0, 0);
  // The spoon's picture has its bowl at the bottom; the whisk's has its wires
  // at the top right, so it is turned over. `origin` is the end in the bowl.
  const look = TOOLS[tool] || TOOLS.spoon;
  const spoon = own(art(scene, cx + w * 0.2, cy, { key: look.key, size: look.size }).setOrigin(...look.origin).setAngle(look.angle).setDepth(depth + 2));
  let spin = 0;
  let last = null;
  return {
    stir(px, py, progress) {
      // The finger anywhere in the rubbing area moves the spoon round the
      // bowl's opening.
      const nx = Phaser.Math.Clamp((px - (area.left + area.width / 2)) / (area.width / 2), -1, 1) * 0.75;
      const ny = Phaser.Math.Clamp((py - (area.top + area.height / 2)) / (area.height / 2), -1, 1) * 0.6;
      spoon.setPosition(cx + (nx * w) / 2, cy + (ny * h) / 2);
      spoon.setAngle(look.angle + nx * 15);
      if (last) spin += Math.hypot(px - last.x, py - last.y) / 90;
      last = { x: px, y: py };
      place(spin, progress);
      base.setFillStyle(lerpColor(lerpColor(colors[0], mixed, 0.4), mixed, progress));
    },
  };
}
