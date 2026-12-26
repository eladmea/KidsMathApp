import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import { art } from '../ui/Art';
import { celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { WAVES, advance, nextWave, newRun, progress, setLane, wave } from '../logic/rhymeRunner';
import { getSkill } from '../curriculum/skills';
import { content } from '../content/index';
import { t } from '../i18n/index';

// Rhyme Runner (ages 3-6): a hedgehog runs on two (or three) forest paths.
// The voice asks "What rhymes with cat?" and names the picture on each path;
// then the pictures roll towards the runner. Tap a path (or its picture) to
// run on it: the picture that reaches the runner is caught. A miss says why
// the words rhyme, and that wave comes back once at the end.
// Its clock follows the scene's time scale, so ?fast walkthroughs run 8x.
//   data: { skillId }
const RUNNER_X = 220;
const START_X = 1140;
const PICTURE_R = 56;
const LANE_Y = { 2: [400, 575], 3: [345, 480, 615] };
const PATH = 0xeed9a8;
const HERO = { key: 'rhyme/hero', emoji: '🦔', size: 120 };

export default class RhymeRunnerScene extends BaseScene {
  static key = 'RhymeRunner';
  static plays = ['RhymeRunner'];
  // The rhyme questions, their explanations and every picture's word are
  // already recorded for Rhyme Time (services/voiceLines.js).
  static voiceGroups() {
    return ['q:rhymes', 'words', 'game: rhyme runner'];
  }

  build({ skillId = 'lit-rhyme-runner' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.rhymeLevel || 'two';
    this.words = content('literacy');
    this.run = newRun(this.levelId, this.words.RHYME_FAMILIES);
    this.lanesY = LANE_Y[this.run.level.lanes];
    this.pictures = [];
    this.phase = 'intro';

    this.addBackdrop(0xd8efc6, { wash: 0.2 });
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 28, onReplay: () => this.askAgain() });
    this.addGameHeader(this.skill);

    // The paths: each one is tapped to run on it.
    this.lanes = this.lanesY.map((y, i) => {
      const lane = this.add.rectangle(640, y, 2400, 112, PATH, 0.72).setStrokeStyle(5, 0xc9a56a, 0.7).setInteractive().setDepth(1);
      lane.on('pointerdown', () => this.choose(i));
      this.tag(`lane:${i}`, lane);
      return lane;
    });

    // The word to rhyme with: its picture and word; tap it to hear it again.
    this.targetDisc = this.add.circle(640, 196, 50, COLORS.white).setStrokeStyle(5, 0xf2b441).setDepth(3).setInteractive({ useHandCursor: true });
    this.targetDisc.on('pointerup', () => this.askAgain());
    this.tag('rhyme:target', this.targetDisc);
    this.targetPicture = null;
    this.targetWord = this.add.text(704, 196, '', textStyle(34, COLORS.ink, { stroke: '#ffffff', strokeThickness: 6 })).setOrigin(0, 0.5).setDepth(3);

    this.runner = this.add.container(RUNNER_X, this.lanesY[this.run.lane] - 12).setDepth(5);
    this.runnerPicture = art(this, 0, 0, HERO);
    this.runner.add(this.runnerPicture);
    this.tag('runner', this.runner);
    this.stride = 0;

    if (this.input.keyboard) {
      const keys = { UP: -1, DOWN: 1 };
      Object.entries(keys).forEach(([key, by]) => this.input.keyboard.on(`keydown-${key}`, () => this.choose(this.run.lane + by)));
      this.events.once('shutdown', () => Object.keys(keys).forEach((key) => this.input.keyboard.off(`keydown-${key}`)));
    }

    this.narrator.say(t('rhyme.intro'), { show: t('rhyme.instructions'), force: true });
    this.setCounter(1, WAVES, 0);
    this.time.delayedCall(4600, () => this.startWave());
    this.report(this.snapshot());
  }

  // ---- a wave ----
  startWave() {
    if (!this.sys.isActive()) return;
    const current = wave(this.run);
    this.phase = 'play';
    this.pictures.forEach((p) => p.destroy());
    if (this.targetPicture) this.targetPicture.destroy();
    this.targetPicture = art(this, 640, 196, { emoji: current.target[0], size: 64 }).setDepth(4);
    this.targetWord.setText(current.target[1]);
    pulse(this, this.targetDisc, { to: 1.15 });
    this.pictures = current.options.map(([emoji], i) => {
      const picture = this.add.container(START_X, this.lanesY[i]).setDepth(4);
      const disc = this.add.circle(0, 0, PICTURE_R, COLORS.white).setStrokeStyle(5, 0x8bc34a);
      picture.add([disc, art(this, 0, 0, { emoji, size: 76 })]);
      picture.setSize(PICTURE_R * 2, PICTURE_R * 2).setInteractive({ useHandCursor: true });
      picture.on('pointerdown', () => this.choose(i));
      this.tag(`picture:${i}`, picture);
      return picture;
    });
    popIn(this, this.pictures);
    this.setCounter(Math.min(this.run.index + 1, this.run.waves.length), this.run.waves.length, this.run.score);
    this.ask(current.retry ? t('rhyme.say.again') : '');
    this.report(this.snapshot());
  }

  // "What rhymes with cat? Hat. Or dog?": the same sentences as Rhyme Time.
  ask(before = '') {
    const current = wave(this.run);
    const names = this.words.listWords(current.options.map(([, word]) => word));
    const question = this.words.say.rhymes.speech({ target: current.target[1], names });
    this.narrator.say(before ? `${before} ${question}` : question, { show: this.words.say.rhymes.prompt({ target: current.target[1] }), force: true });
  }

  askAgain() {
    if (this.phase === 'play') this.ask();
  }

  choose(lane) {
    if (this.phase !== 'play' && this.phase !== 'intro') return;
    if (!setLane(this.run, lane)) return;
    play(this, 'kitchen-tap', { volume: 0.35 });
    this.tweens.killTweensOf(this.runner);
    this.tweens.add({ targets: this.runner, y: this.lanesY[this.run.lane] - 12, duration: 160, ease: 'Quad.easeOut' });
    this.report(this.snapshot());
  }

  update(time, delta) {
    if (!this.built) return;
    // The hedgehog's stride, always.
    this.stride += delta / 1000;
    this.runnerPicture.setY(-Math.abs(Math.sin(this.stride * 9)) * 7);
    if (this.phase !== 'play') return;
    const events = advance(this.run, (Math.min(delta, 100) * this.time.timeScale) / 1000);
    const k = progress(this.run);
    this.pictures.forEach((picture) => picture.setX(START_X - (START_X - RUNNER_X - 70) * k));
    events.forEach((e) => (e.type === 'catch' ? this.caught(e) : this.report(this.snapshot())));
  }

  caught({ correct, lane }) {
    const current = wave(this.run);
    this.phase = 'caught';
    const picture = this.pictures[lane];
    if (correct) {
      play(this, 'correct');
      celebrate(this, RUNNER_X + 60, this.lanesY[lane], { count: 14 });
      this.tweens.add({ targets: picture, x: RUNNER_X, scale: 0, duration: 260 });
      // "Cat. Hat!": both words, each recorded on its own.
      speak(`${current.target[1]}. ${current.match[1]}!`, { force: true });
    } else {
      play(this, 'wrong', { volume: 0.5 });
      oops(this, RUNNER_X + 60, this.lanesY[lane], { shake: false });
      this.tweens.add({ targets: picture, x: picture.x + 14, duration: 60, yoyo: true, repeat: 3 });
      const right = this.pictures[current.answer];
      this.tweens.add({ targets: right, scale: 1.2, duration: 320, yoyo: true, repeat: 3 });
      speak(this.words.say.rhymes.explain({ target: current.target[1], match: current.match[1] }), { force: true });
    }
    this.setCounter(Math.min(this.run.index + 1, this.run.waves.length), this.run.waves.length, this.run.score);
    this.report(this.snapshot());
    this.time.delayedCall(correct ? 1800 : 3600, () => {
      if (!this.sys.isActive()) return;
      if (nextWave(this.run)) this.startWave();
      else this.finish();
    });
  }

  finish() {
    this.phase = 'done';
    this.pictures.forEach((p) => p.destroy());
    this.pictures = [];
    celebrate(this, 640, 360, { count: 40 });
    const big = art(this, 640, 400, { ...HERO, size: 170 }).setDepth(20);
    popIn(this, big);
    this.report(this.snapshot());
    this.time.delayedCall(1600, () => this.finishRound(this.skill.id, this.run.score, WAVES));
  }

  snapshot() {
    const run = this.run;
    const current = wave(run);
    return {
      step: this.phase,
      level: this.levelId,
      lanes: run.level.lanes,
      lane: run.lane,
      wave: run.index,
      waves: run.waves.length,
      moving: run.phase,
      target: current ? current.target[1] : null,
      answer: current ? current.answer : null,
      retry: Boolean(current && current.retry),
      score: run.score,
      results: run.results.map((r) => ({ ...r })),
    };
  }
}
