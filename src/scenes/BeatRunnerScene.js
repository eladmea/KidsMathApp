import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import { glyph } from '../ui/Art';
import { celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, popStyle, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { PARTS, TOTAL, advance, beat, cactiShown, height, jump, jumpWindow, label, newRun, nextPart, numberText, onGround, retry } from '../logic/beatRunner';
import { getSkill } from '../curriculum/skills';
import { content } from '../content/index';
import { t } from '../i18n/index';

// Beat Runner (ages 5-10): the cheetah runs to the beat over numbered marks; the
// cacti stand on the skip count (2, 4, 6... or 1½, 3, 4½...). Tap anywhere
// (or press space) to jump, and the voice counts each cactus cleared. In a
// night part the cacti are hidden: jump on the numbers of the count. Each
// part starts at a flag, and a bump runs that part again from its flag;
// after two bumps the night lifts. Three parts, 2 points each (1 after a
// bump or a jump over nothing).
// The run's clock is real time even under ?fast, so walkthroughs can jump.
//   data: { skillId }
const RUNNER_X = 330;
const GROUND_Y = 560;
const SPACING = 150; // pixels between marks
const JUMP_PX = 150;
const LEAD_MS = 1600; // standing at the flag before a part runs
const SHOW = { from: -3, to: 8 }; // marks drawn around the runner
const RUNNER = '🐆';

export default class BeatRunnerScene extends BaseScene {
  static key = 'BeatRunner';
  static plays = ['BeatRunner'];
  // Its recordings for the numbers it counts along (services/voiceLines.js).
  static voiceGroups() {
    return ['game: beat runner'];
  }

  build({ skillId = 'math-beat-runner' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.beatLevel || 'twos';
    this.run = newRun(this.levelId);
    this.phase = 'ready';
    this.marks = new Map();
    this.cacti = new Map();
    this.lastMark = 0;
    this.jumpNow = false;
    this.pack = content('dots');

    this.addBackdrop(0xfbe3b0, { wash: 0.35 });
    this.night = this.add.rectangle(640, 360, 2400, 1600, 0x1a2350, 0.62).setAlpha(0).setDepth(1);
    this.moon = glyph(this, 1140, 200, '🌙', 70).setAlpha(0).setDepth(1);
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 28 });
    this.addGameHeader(this.skill);

    // The ground, and an invisible area over the course that takes taps.
    this.add.rectangle(640, GROUND_Y + 400, 2400, 800, 0xd9a35b).setDepth(2);
    this.add.rectangle(640, GROUND_Y + 4, 2400, 12, 0x8bc34a).setDepth(2);
    this.track = this.add.rectangle(640, 440, 1280, 520, 0xffffff, 0).setInteractive().setDepth(0);
    this.tag('track', this.track);
    this.countBadge = this.add.text(640, 200, '', textStyle(32, COLORS.ink)).setOrigin(0.5).setDepth(6);

    this.runner = this.add.container(RUNNER_X, GROUND_Y - 46).setDepth(5);
    this.runnerPicture = glyph(this, 0, 0, RUNNER, 104).setFlipX(true);
    this.runner.add(this.runnerPicture);
    this.tag('runner', this.runner);

    this.input.on('pointerdown', (pointer, over) => {
      if (over.length && !over.includes(this.track)) return;
      this.tapJump();
    });
    if (this.input.keyboard) {
      ['SPACE', 'UP'].forEach((key) => this.input.keyboard.on(`keydown-${key}`, () => this.tapJump()));
      this.events.once('shutdown', () => ['SPACE', 'UP'].forEach((key) => this.input.keyboard.off(`keydown-${key}`)));
    }

    this.narrator.say(t('beat.intro'), { show: t('beat.instructions'), force: true });
    this.startPart(true);
  }

  // ---- drawing ----
  markX(mark) {
    return RUNNER_X + (mark - this.run.part.time / beat(this.run)) * SPACING;
  }

  // Marks and cacti near the runner: made when they come in, dropped when
  // they leave.
  drawCourse() {
    const part = this.run.part;
    const at = part.time / beat(this.run);
    const from = Math.max(0, Math.floor(at + SHOW.from));
    const to = Math.min(part.end, Math.ceil(at + SHOW.to));
    for (const [mark, sprite] of this.marks) {
      if (mark < from || mark > to) {
        sprite.destroy();
        this.marks.delete(mark);
      }
    }
    for (const [mark, sprite] of this.cacti) {
      if (mark < from || mark > to) {
        sprite.destroy();
        this.cacti.delete(mark);
      }
    }
    for (let mark = from; mark <= to; mark++) {
      if (!this.marks.has(mark)) this.marks.set(mark, this.makeMark(mark));
      if (part.cacti.includes(mark) && !this.cacti.has(mark)) this.cacti.set(mark, this.makeCactus(mark));
    }
    this.marks.forEach((sprite, mark) => sprite.setX(this.markX(mark)));
    this.cacti.forEach((sprite, mark) => {
      sprite.setX(this.markX(mark));
      sprite.setAlpha(cactiShown(part) || part.cleared.includes(mark) || sprite.revealed ? 1 : 0);
    });
  }

  makeMark(mark) {
    const part = this.run.part;
    const sprite = this.add.container(this.markX(mark), GROUND_Y + 52).setDepth(3);
    if (mark === 0 || mark === part.end) {
      sprite.add(glyph(this, mark === 0 ? -60 : 0, -110, mark === 0 ? '🚩' : '🏁', 64));
      return sprite;
    }
    const text = numberText(label(this.run, mark));
    sprite.add(this.add.circle(0, 0, 32, 0xfff6e0).setStrokeStyle(4, 0xb07a3a));
    sprite.add(this.add.text(0, 1, text, popStyle(text.length >= 3 ? 22 : 28, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5));
    return sprite;
  }

  makeCactus(mark) {
    const sprite = this.add.container(this.markX(mark), GROUND_Y - 38).setDepth(4);
    sprite.add(glyph(this, 0, 0, '🌵', 84));
    return sprite;
  }

  // ---- playing ----
  startPart(fresh) {
    const part = this.run.part;
    this.phase = 'ready';
    this.lastMark = 0;
    this.jumpNow = false;
    this.marks.forEach((s) => s.destroy());
    this.cacti.forEach((s) => s.destroy());
    this.marks.clear();
    this.cacti.clear();
    this.runner.setY(GROUND_Y - 46).setAngle(0);
    this.countBadge.setText(t('beat.countBy', { by: numberText(part.by) }));
    pulse(this, this.countBadge, { to: 1.15 });
    const dark = part.night && !part.lifted;
    this.tweens.add({ targets: [this.night, this.moon], alpha: dark ? 1 : 0, duration: 500 });
    this.countBadge.setColor(dark ? '#ffffff' : '#2d3142');
    this.drawCourse();
    this.setCounter(this.run.index + 1, PARTS, this.run.score);
    // One line, so the voice list finds every key (services/voiceLines.js).
    // prettier-ignore
    const line = part.night ? (part.lifted ? 'beat.say.lifted' : 'beat.say.night') : 'beat.say.day';
    // The first part's words are in the intro; a bump has said its own.
    const first = fresh && this.run.index === 0;
    if (!first && (fresh || part.lifted)) this.time.delayedCall(200, () => this.narrator.say(t(line), { force: true }));
    // Counted in real time (like the run), so under ?fast the voice still
    // has a moment.
    this.waitMs = LEAD_MS + (first ? 1400 : 0);
    this.report(this.snapshot());
  }

  tapJump() {
    if (this.phase !== 'run') return;
    if (!jump(this.run)) return;
    play(this, 'kitchen-tap', { volume: 0.3, detune: 300 });
    this.jumpNow = false;
    this.report(this.snapshot());
  }

  update(time, delta) {
    if (!this.built) return;
    if (this.phase === 'ready') {
      this.waitMs -= delta;
      if (this.waitMs <= 0) {
        this.phase = 'run';
        this.report(this.snapshot());
      }
      return;
    }
    if (this.phase !== 'run') return;
    const events = advance(this.run, Math.min(delta, 100) / 1000);
    const part = this.run.part;
    // A soft tick on every mark: the beat.
    const mark = Math.floor(part.time / beat(this.run) + 1e-6);
    if (mark > this.lastMark) {
      this.lastMark = mark;
      if (!events.some((e) => e.type === 'bump')) play(this, 'kitchen-tap', { volume: 0.18, detune: -400 });
    }
    this.runner.setY(GROUND_Y - 46 - height(this.run) * JUMP_PX);
    this.runnerPicture.setY(onGround(this.run) ? -Math.abs(Math.sin((part.time / beat(this.run)) * Math.PI)) * 6 : 0);
    this.runner.setAngle(onGround(this.run) ? 0 : 8);
    this.drawCourse();
    events.forEach((e) => this.handle(e));
    // Walkthroughs read when a jump would clear the next cactus.
    const w = jumpWindow(this.run);
    const now = this.phase === 'run' && Boolean(w) && onGround(this.run) && part.time >= w.from && part.time <= w.to;
    if (now !== this.jumpNow) {
      this.jumpNow = now;
      this.report(this.snapshot());
    }
  }

  handle(event) {
    const part = this.run.part;
    if (event.type === 'clear') {
      const cactus = this.cacti.get(event.mark);
      if (cactus && !cactiShown(part)) {
        cactus.revealed = true;
        popIn(this, cactus, { duration: 200 });
      }
      play(this, 'star', { volume: 0.4, detune: part.cleared.length * 100 });
      celebrate(this, this.markX(event.mark), GROUND_Y - 40, { count: 8 });
      this.sayValue(event.value);
      this.report(this.snapshot());
    } else if (event.type === 'bump') {
      this.bump(event.mark);
    } else if (event.type === 'part') {
      this.phase = 'between';
      this.setCounter(this.run.index + 1, PARTS, this.run.score);
      this.report(this.snapshot());
    } else if (event.type === 'finished') {
      this.finish();
    }
    if (event.type === 'part' && !this.run.finished) {
      play(this, 'correct', { volume: 0.5 });
      this.time.delayedCall(900, () => {
        nextPart(this.run);
        this.startPart(true);
      });
    }
  }

  sayValue(value) {
    if (value === Math.floor(value)) speak(this.pack.say.dots.number({ number: value }));
    else speak(t('beat.say.half', { whole: Math.floor(value) }));
  }

  bump(mark) {
    this.phase = 'fallen';
    const cactus = this.cacti.get(mark);
    if (cactus) {
      cactus.revealed = true;
      cactus.setAlpha(1);
    }
    oops(this, RUNNER_X, GROUND_Y - 50);
    play(this, 'wrong', { volume: 0.45 });
    this.cameras.main.shake(160, 0.006);
    this.tweens.add({ targets: this.runner, angle: -70, duration: 220 });
    this.narrator.say(t('beat.say.bump'), { force: true });
    this.report(this.snapshot());
    this.time.delayedCall(1300, () => {
      retry(this.run);
      this.startPart(false);
    });
  }

  finish() {
    this.phase = 'done';
    celebrate(this, 640, 360, { count: 40 });
    const big = glyph(this, 640, 360, RUNNER, 150).setFlipX(true).setDepth(20);
    popIn(this, big);
    this.report(this.snapshot());
    this.time.delayedCall(1600, () => this.finishRound(this.skill.id, this.run.score, TOTAL));
  }

  snapshot() {
    const run = this.run;
    const part = run.part;
    const w = jumpWindow(run);
    return {
      step: this.phase,
      level: this.levelId,
      part: run.index,
      parts: run.parts.length,
      by: part.by,
      night: part.night,
      shown: cactiShown(part),
      cacti: part.cacti.map((m) => label(run, m)),
      next: w ? label(run, w.mark) : null,
      cleared: part.cleared.map((m) => label(run, m)),
      jumpNow: this.jumpNow,
      bumps: part.bumps,
      extra: part.extra,
      score: run.score,
      results: run.results.map((r) => ({ ...r })),
    };
  }
}
