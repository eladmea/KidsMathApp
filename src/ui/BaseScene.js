import Phaser from 'phaser';
import { reportScene, reportState, reportTap, tag } from '../services/testBridge';
import { stop as stopSpeech } from '../services/speech';
import { preloadScene } from '../services/voicePreload';
import { glyph } from './Art';
import { backdropKey, loadBackdrop } from '../services/assets';
import { coverFit } from '../logic/backdrop';
import * as router from '../services/router';
import { enterScene } from '../services/playClock';
import { isTimeUp } from '../services/session';
import Button from './Button';
import IconText from './IconText';
import { celebrate, oops, pulse, tapSpark } from './Juice';
import { COLORS, textStyle } from './theme';
import { skillTitle } from '../i18n/names';
import { t } from '../i18n/index';

// Every scene is laid out in a fixed 1280 x 720 "safe area" that is always
// fully visible. The canvas grows (Scale.EXPAND) to fill wider phones or
// squarer tablets, and the camera keeps the safe area centred, so the extra
// space shows more background instead of black bars. `this.view` is the whole
// visible area in the same coordinates, for things pinned to the screen edges
// and for backgrounds.
export const SAFE = { width: 1280, height: 720 };

// Browser tests open the game with ?fast: timers and tweens run 8x faster.
const TEST_SPEED = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fast') ? 8 : 1;

// Opening a scene first downloads the recordings it will say (see
// services/voicePreload.js). A spinner shows if that takes longer than
// LOADING_AFTER_MS; after MAX_VOICE_WAIT_MS (6 s, a slow network) the scene opens
// anyway and the rest keeps downloading.
const LOADING_AFTER_MS = 250;
const MAX_VOICE_WAIT_MS = 6000;

// The name of a scene's backdrop (src/assets/backdrops/<name>.webp): the
// scene's key, unless the scene picks one for its data with
// `static backdropName(data)` (an island per subject, say).
const backdropOf = (Scene, key, data) => (Scene && Scene.backdropName ? Scene.backdropName(data) : key);

// Waits for a scene's recordings and its backdrop, at most `ms`.
export function voiceReady(key, data = {}, scenes = null, ms = MAX_VOICE_WAIT_MS) {
  const target = scenes && scenes.getScene(key);
  const Scene = target && target.constructor;
  // prepare() first: it can settle what the scene will use (a round's numbers).
  const lines = Scene && Scene.prepare ? Scene.prepare(data) : [];
  const groups = Scene && Scene.voiceGroups ? Scene.voiceGroups(data) : [];
  const backdrop = scenes ? loadBackdrop(scenes.game.textures, backdropOf(Scene, key, data)) : Promise.resolve();
  const capped = new Promise((resolve) => setTimeout(resolve, ms));
  return Promise.race([Promise.all([preloadScene(key, { groups, lines }).catch(() => 0), backdrop]), capped]);
}

// Each scene names itself with `static key = 'Quiz'` (the registry in
// scenes/registry.js picks every scene up, so nothing else needs editing).
export default class BaseScene extends Phaser.Scene {
  // A scene that needs physics says so with `static physics = { ... }`
  // (Phaser's scene physics config, e.g. Matter for Fling Fort).
  constructor() {
    super(new.target.physics ? { key: new.target.key, physics: new.target.physics } : new.target.key);
  }

  create(data) {
    this.built = false;
    this.leaving = false;
    this.waitingForVoice = false;
    this.startData = data || {};
    this.backButton = null;
    this.backdrop = null;
    this.backdropWash = null;
    // A twinkle wherever a finger touches. A scene where that would get in
    // the way (drawing, for one) sets this to false in build().
    this.tapSparkles = true;
    this.juiceAt = -Infinity;
    reportScene(this.scene.key);
    enterScene(this.scene.key);
    this.view = new Phaser.Geom.Rectangle(0, 0, SAFE.width, SAFE.height);
    this.scale.on('resize', this.fitCamera, this);
    this.input.on('pointerdown', this.sparkAt, this);
    this.input.on('pointerdown', reportTap);
    this.input.on('pointerup', reportTap);
    this.events.on('sfx', this.feedback, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.fitCamera, this);
      this.input.off('pointerdown', this.sparkAt, this);
      this.input.off('pointerdown', reportTap);
      this.input.off('pointerup', reportTap);
      this.events.off('sfx', this.feedback, this);
      stopSpeech();
    });
    this.time.timeScale = TEST_SPEED;
    this.tweens.timeScale = TEST_SPEED;
    this.fitCamera();
    this.build(this.startData);
    this.built = true;
    this.fitCamera();
    this.fadeInScene();
  }

  // Every scene arrives with a short, soft fade from cream, instead of a hard
  // cut. The cover takes no taps, so the scene can be used straight away.
  fadeInScene() {
    const cover = this.add.rectangle(SAFE.width / 2, SAFE.height / 2, SAFE.width * 3, SAFE.height * 3, COLORS.cream).setDepth(1000);
    this.tweens.add({ targets: cover, alpha: 0, duration: 240, ease: 'Sine.easeOut', onComplete: () => cover.destroy() });
  }

  sparkAt(pointer) {
    if (this.tapSparkles) tapSpark(this, pointer.worldX, pointer.worldY);
  }

  // Every game plays the 'correct' and 'wrong' sounds (services/audio.js),
  // so those also bring sparkles or a soft puff: where the child just
  // touched, or mid-screen if they didn't. A scene that shows its own
  // (celebrate() / oops() from Juice) is left alone.
  feedback(key) {
    if (key !== 'correct' && key !== 'wrong') return;
    const pointer = this.input.activePointer;
    const touched = pointer && (pointer.isDown || this.game.loop.time - pointer.upTime < 1500);
    const x = touched ? pointer.worldX : SAFE.width / 2;
    const y = touched ? pointer.worldY : SAFE.height / 2 - 60;
    this.time.delayedCall(40, () => {
      if (this.leaving || this.time.now - this.juiceAt < 300) return;
      if (key === 'correct') celebrate(this, x, y, { count: 18 });
      else oops(this, x, y, { shake: false });
    });
  }

  // Fits the camera to the screen and re-pins the edge-anchored objects.
  fitCamera() {
    const { width, height } = this.scale;
    const camera = this.cameras.main;
    camera.setSize(width, height);
    camera.centerOn(SAFE.width / 2, SAFE.height / 2);
    this.view.setTo((SAFE.width - width) / 2, (SAFE.height - height) / 2, width, height);
    if (!this.built || this.leaving) return;
    this.fitBackdrop();
    if (this.backButton) this.backButton.setPosition(this.view.x + 70, this.view.y + 70);
    this.layout();
  }

  // The scene's painted backdrop filling the screen behind everything, or
  // `color` when it has none (or it hasn't loaded). Call it first in build().
  // `wash` (0 to 1) lays `color` over the picture at that strength, for a
  // scene whose light cards and text need a calmer background.
  addBackdrop(color, { wash = 0 } = {}) {
    const name = backdropOf(this.constructor, this.scene.key, this.startData);
    const key = backdropKey(name);
    const painted = this.textures.exists(key);
    this.backdrop = painted ? this.add.image(0, 0, key) : this.add.rectangle(0, 0, 10, 10, color);
    this.backdropWash = painted && wash ? this.add.rectangle(0, 0, 10, 10, color, wash) : null;
    this.report({ backdrop: painted ? name : null });
    return this.backdrop;
  }

  fitBackdrop() {
    if (!this.backdrop) return;
    const v = this.view;
    if (this.backdrop.type === 'Image') {
      const { x, y, scale } = coverFit(this.backdrop, v);
      this.backdrop.setPosition(x, y).setScale(scale);
    } else {
      this.backdrop.setPosition(v.centerX, v.centerY).setSize(v.width, v.height);
    }
    if (this.backdropWash) this.backdropWash.setPosition(v.centerX, v.centerY).setSize(v.width, v.height);
  }

  // Scenes create their objects here (called once)...
  build() {}

  // ...and pin edge-anchored objects to `this.view` here (on every resize).
  layout() {}

  // Name an object for browser tests.
  tag(name, object) {
    return tag(name, object);
  }

  report(patch) {
    reportState(patch);
  }

  // The round ← button in the top-left corner. Goes back by default.
  addBackButton(onTap = () => this.back()) {
    this.backButton = new Button(this, 0, 0, { label: '←', width: 84, height: 84, fontSize: 44, color: COLORS.white, textColor: COLORS.ink, onTap });
    this.backButton.setDepth(40);
    this.tag('back', this.backButton.box);
    return this.backButton;
  }

  // The places a child picks what to play next (the map, an island, the game
  // lists) call this first: once today's time is up they go to the goodbye
  // screen instead. A round already started is never cut short.
  timeUpGate() {
    if (!isTimeUp()) return false;
    this.leaving = true;
    this.reset('TimeUp');
    return true;
  }

  // A game's header under the ← button: the skill's title on the left, and
  // a counter on the right ("2 / 5   ⭐ 1", see setCounter).
  addGameHeader(skill) {
    this.addHeader(skill.emoji, skillTitle(skill));
  }

  // The same for anything else (a mini-game): headerCounter.setText() shows
  // its counter.
  addHeader(emoji, title) {
    // A white edge keeps the title readable over a painted backdrop.
    this.headerTitle = new IconText(this, 30, 150, t('quiz.title', { emoji, title }), textStyle(24, COLORS.gray, { stroke: '#ffffff', strokeThickness: 5 })).setOrigin(0, 0.5);
    this.headerCounter = new IconText(this, 1250, 150, '', textStyle(28)).setOrigin(1, 0.5);
    this.headerScore = null;
  }

  // `index` counts from 1. The counter swells when the score goes up.
  setCounter(index, total, score, icon = '⭐') {
    this.headerCounter.setText(`${t('common.progress', { index, total })}   ${icon} ${score}`);
    if (this.headerScore !== null && score > this.headerScore) pulse(this, this.headerCounter, { to: 1.18 });
    this.headerScore = score;
  }

  // The end of a game's round: Results saves it and offers "Again".
  finishRound(skillId, score, total) {
    this.swap('Results', {
      skillIds: [skillId],
      mode: 'practice',
      score,
      total,
      tallies: { [skillId]: { correct: score, total } },
      replay: { key: this.scene.key, data: this.startData },
      adventureStep: this.startData.adventureStep,
    });
  }

  // Starts `key` once its recordings are downloaded (see voiceReady). (Not
  // called open(): scenes use that name for their own things.) Taps
  // while waiting do nothing, so a double tap opens one scene.
  startWhenVoiceReady(key, data, start) {
    if (this.waitingForVoice) return;
    this.waitingForVoice = true;
    let spinner = null;
    const showSpinner = setTimeout(() => {
      if (this.sys.isActive()) spinner = this.loadingSpinner();
    }, LOADING_AFTER_MS);
    voiceReady(key, data, this.scene.manager).then(() => {
      clearTimeout(showSpinner);
      if (spinner) spinner.destroy();
      this.waitingForVoice = false;
      if (this.sys.isActive()) start();
    });
  }

  // A dimmed screen with a turning hourglass, taking every tap.
  loadingSpinner() {
    const cover = this.add.container(0, 0).setDepth(2000);
    const shade = this.add.rectangle(SAFE.width / 2, SAFE.height / 2, SAFE.width * 3, SAFE.height * 3, COLORS.white, 0.55).setInteractive();
    const sand = glyph(this, SAFE.width / 2, SAFE.height / 2, '⏳', 90);
    cover.add([shade, sand]);
    this.tweens.add({ targets: sand, angle: 180, duration: 700, repeat: -1, repeatDelay: 200, ease: 'Sine.easeInOut' });
    this.report({ loadingVoice: true });
    return cover;
  }

  // Opens another scene; back() returns here with the same data.
  go(key, data = {}) {
    this.startWhenVoiceReady(key, data, () => {
      router.push({ key: this.scene.key, data: this.startData });
      this.scene.start(key, data);
    });
  }

  // Back to the scene this one was opened from (the map if there is none).
  back() {
    const previous = router.peek() || { key: 'WorldMap', data: {} };
    this.startWhenVoiceReady(previous.key, previous.data, () => {
      router.pop();
      this.scene.start(previous.key, previous.data);
    });
  }

  // Replaces this scene with another in the same place in the history (a
  // finished quiz becomes its results; "back" from either goes to the same
  // place).
  swap(key, data = {}) {
    this.startWhenVoiceReady(key, data, () => this.scene.start(key, data));
  }

  // Starts a scene with a fresh history (e.g. after picking a player).
  reset(key, data = {}) {
    this.startWhenVoiceReady(key, data, () => {
      router.clear();
      this.scene.start(key, data);
    });
  }

  // Plays this scene again from the start, keeping its place in the history.
  replay(data = this.startData) {
    this.scene.restart(data);
  }
}
