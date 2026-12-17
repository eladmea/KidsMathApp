import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import { IdleHint } from '../ui/HintArrow';
import { art } from '../ui/Art';
import { celebrate, pulse } from '../ui/Juice';
import { COLORS, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { emojiKey, texture } from '../services/assets';
import { closestPair, dotLabels, getLevel, placeDots, stepOf, traceOutline } from '../logic/connectDots';
import { shuffle } from '../curriculum/random';
import { getSkill } from '../curriculum/skills';
import { content } from '../content/index';
import { t } from '../i18n/index';

// Connect the Dots (ages 3-8): numbered dots (or letters) sit round the
// outline of a hidden picture. Tap them in order, or slide a finger from one
// to the next: a line joins each to the last, and when the last joins the
// first, the picture appears and is named. Ages 3-4 see the next dot glow.
// A point for each picture drawn without tapping a wrong dot. After a few
// seconds without a tap, or two wrong taps, the next dot is shown.
//   data: { skillId }
const BOX = { x: 640, y: 430, size: 470 };
const GRID = 64;
const DOT = 17;
const REACH = 44;
const MIN_GAP = 50;
const NEXT_MS = 2600;

// The outline of each picture, worked out once from its transparency.
const outlines = new Map();

export default class ConnectDotsScene extends BaseScene {
  static key = 'ConnectDots';
  static plays = ['ConnectDots'];

  build({ skillId = 'math-dots' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.dotsLevel || 'ten';
    this.level = getLevel(this.levelId);
    this.pack = content('dots');
    this.index = 0;
    this.score = 0;
    this.objects = [];
    this.busy = true;

    this.bg = this.addBackdrop(0xf3f0ff, { wash: 0.35 });
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 30 });
    this.addGameHeader(this.skill);
    this.lines = this.add.graphics().setDepth(2);

    // Pictures whose dots are far enough apart to tap, for every picture of
    // this level (the most dots any of them has).
    const most = Math.max(...Array.from({ length: this.level.pictures }, (_, i) => this.labelsOf(i).length));
    this.pictures = shuffle(this.pack.PICTURES.filter(([emoji]) => this.dotsFor(emoji, most)))
      .slice(0, this.level.pictures);

    this.input.on('pointerdown', (pointer) => this.touch(pointer, true));
    this.input.on('pointermove', (pointer) => pointer.isDown && this.touch(pointer, false));
    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 6000 });

    const intro = this.level.kind === 'letters' ? 'dots.introLetters' : this.level.steps ? null : 'dots.introNumbers';
    if (intro) this.narrator.say(t(intro), { show: t('dots.instructions'), force: true });
    this.newPicture();
  }

  labelsOf(index) {
    return dotLabels(this.level, index, this.pack.ALPHABET);
  }

  // The dots round a picture, in game coordinates, or null when its outline
  // can't be traced or its dots would be too close together to tap.
  dotsFor(emoji, count) {
    const found = texture(this, emojiKey(emoji));
    if (!found) return null;
    const frame = this.textures.getFrame(found.key, found.frame);
    const id = `${found.key}/${found.frame || ''}`;
    if (!outlines.has(id)) {
      const mask = [];
      for (let y = 0; y < GRID; y++) {
        for (let x = 0; x < GRID; x++) {
          const alpha = this.textures.getPixelAlpha(Math.floor(((x + 0.5) * frame.width) / GRID), Math.floor(((y + 0.5) * frame.height) / GRID), found.key, found.frame);
          mask.push(alpha > 128);
        }
      }
      outlines.set(id, traceOutline(mask, GRID, GRID));
    }
    const scale = BOX.size / Math.max(frame.width, frame.height);
    const width = frame.width * scale;
    const height = frame.height * scale;
    const dots = placeDots(outlines.get(id), count).map(({ x, y }) => ({
      x: BOX.x - width / 2 + ((x + 0.5) / GRID) * width,
      y: BOX.y - height / 2 + ((y + 0.5) / GRID) * height,
    }));
    return dots.length === count && closestPair(dots) >= MIN_GAP ? dots : null;
  }

  // ---- a picture ----
  newPicture() {
    this.objects.forEach((o) => o.destroy());
    this.objects = [];
    this.lines.clear().setAlpha(1);
    const [emoji, name] = this.pictures[this.index];
    this.emoji = emoji;
    this.name = name;
    this.labels = this.labelsOf(this.index);
    this.points = this.dotsFor(emoji, this.labels.length);
    this.next = 0;
    this.misses = 0;
    this.busy = false;

    this.picture = art(this, BOX.x, BOX.y, { emoji, size: BOX.size / 1.15 }).setAlpha(0).setDepth(1);
    this.objects.push(this.picture);
    this.dots = this.points.map((point, i) => {
      const dot = this.add.circle(point.x, point.y, DOT, COLORS.white).setStrokeStyle(5, COLORS.ink).setDepth(3);
      // The label sits just outside the outline, away from the middle.
      const away = Math.atan2(point.y - BOX.y, point.x - BOX.x);
      const label = this.add.text(point.x + Math.cos(away) * 36, point.y + Math.sin(away) * 34, this.labelText(i), textStyle(26, COLORS.ink, { fontStyle: 'bold' })).setOrigin(0.5).setDepth(3);
      this.objects.push(dot, label);
      this.tag(`dot:${i}`, dot);
      return { dot, label };
    });
    this.glow = this.add.circle(0, 0, DOT + 12, COLORS.yellow, 0.55).setDepth(2.5).setVisible(false);
    this.objects.push(this.glow);
    if (this.level.steps) this.narrator.say(t(`dots.by${stepOf(this.level, this.index)}`), { show: t('dots.instructions'), force: this.index === 0 });
    this.showNext(this.levelId === 'ten');
    this.setCounter(this.index + 1, this.level.pictures, this.score, '✏️');
    this.hint.reset();
    this.report({ step: 'play', index: this.index, total: this.level.pictures, level: this.levelId, labels: this.labels.map(String), next: 0, misses: 0, score: this.score, picture: emoji });
  }

  labelText(i) {
    const label = this.labels[i];
    return this.level.kind === 'letters' ? String(label).toUpperCase() : String(label);
  }

  // The glow round the next dot (always for the youngest, else after misses).
  showNext(show) {
    if (!show || this.next >= this.points.length) return this.glow.setVisible(false);
    const point = this.points[this.next];
    this.glow.setPosition(point.x, point.y).setVisible(true);
    this.tweens.killTweensOf(this.glow);
    this.glow.setScale(1);
    this.tweens.add({ targets: this.glow, scale: 1.25, yoyo: true, repeat: -1, duration: 420 });
  }

  hintPoint() {
    if (this.busy || this.next >= this.points.length) return null;
    return this.points[this.next];
  }

  // ---- touching ----
  touch(pointer, down) {
    if (this.busy) return;
    const x = pointer.worldX;
    const y = pointer.worldY;
    let nearest = -1;
    let best = REACH;
    this.points.forEach((point, i) => {
      const d = Math.hypot(point.x - x, point.y - y);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    if (nearest < 0) return;
    if (nearest === this.next) this.connect();
    else if (down && nearest > this.next) this.miss(nearest);
  }

  saying(i) {
    const label = this.labels[i];
    return this.level.kind === 'letters' ? this.pack.say.dots.letter({ letter: label }) : this.pack.say.dots.number({ number: label });
  }

  connect() {
    const i = this.next;
    const { dot } = this.dots[i];
    dot.setFillStyle(COLORS.primary);
    pulse(this, dot, { to: 1.3 });
    play(this, 'ding', { volume: 0.35, detune: Math.min(i, 24) * 40 });
    speak(this.saying(i));
    this.next += 1;
    this.drawLines();
    this.hint.reset();
    if (this.next >= this.points.length) return this.drawn();
    this.showNext(this.levelId === 'ten' || this.misses >= 2);
    this.report({ step: 'play', next: this.next });
  }

  miss(i) {
    this.misses += 1;
    play(this, 'wrong', { volume: 0.4 });
    const { dot } = this.dots[i];
    this.tweens.add({ targets: dot, x: dot.x + 6, yoyo: true, repeat: 2, duration: 50 });
    // Say the one to find, so the child hears what comes next.
    speak(this.saying(this.next));
    this.showNext(this.levelId === 'ten' || this.misses >= 2);
    this.report({ step: 'play', misses: this.misses, lastMiss: i });
  }

  drawLines(closed = false) {
    this.lines.clear().lineStyle(7, COLORS.primary, 1);
    const done = this.points.slice(0, this.next);
    for (let i = 1; i < done.length; i++) this.lines.lineBetween(done[i - 1].x, done[i - 1].y, done[i].x, done[i].y);
    if (closed) this.lines.lineBetween(done[done.length - 1].x, done[done.length - 1].y, done[0].x, done[0].y);
  }

  // The last dot joins the first, and the picture appears.
  drawn() {
    this.busy = true;
    this.glow.setVisible(false);
    this.drawLines(true);
    if (this.misses === 0) this.score += 1;
    this.time.delayedCall(350, () => {
      play(this, 'correct');
      celebrate(this, BOX.x, BOX.y);
      this.tweens.add({ targets: this.picture, alpha: 1, duration: 600 });
      this.tweens.add({ targets: this.dots.flatMap(({ dot, label }) => [dot, label]), alpha: 0, duration: 500 });
      this.tweens.add({ targets: this.lines, alpha: 0.35, duration: 600 });
      this.narrator.say(`${t('dots.done')} ${this.pack.say.dots.picture({ name: this.name })}`, { show: t('dots.instructions') });
    });
    this.setCounter(this.index + 1, this.level.pictures, this.score, '✏️');
    this.report({ step: 'drawn', next: this.next, score: this.score, clean: this.misses === 0 });
    this.time.delayedCall(NEXT_MS, () => {
      this.index += 1;
      if (this.index >= this.level.pictures) this.finishRound(this.skill.id, this.score, this.level.pictures);
      else this.newPicture();
    });
  }
}
