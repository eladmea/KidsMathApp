import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import Button from '../ui/Button';
import { IdleHint } from '../ui/HintArrow';
import { glyph } from '../ui/Art';
import { celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, popStyle, textStyle } from '../ui/theme';
import { play } from '../services/audio';
import { speak } from '../services/speech';
import { session } from '../services/session';
import { loadDefense, saveDefense } from '../services/storage';
import { HEARTS, MAPS, allFacts, bestEmptyPad, build, castleFell, emptyRecord, factorsFor, getLevel, makePath, mapOpen, newGame, pointAt, priceOf, recordRound, starsFor, startWave, step, upgradeOf, waveNumbers, waveOver } from '../logic/numberDefense';
import { getSkill } from '../curriculum/skills';
import { t } from '../i18n/index';

// Number Defense (ages 7-10): friendly bugs march along the path to the
// castle, each carrying a number. Tap a stone to build a "×2" (or ×5, ×10 ...)
// tower; a tower only stops bugs whose number is in its times table, and
// shows the fact as it zaps ("3 × 5"). Before each wave the numbers coming
// show at the top left; build, then tap Go. A bug that gets through costs
// the castle a heart and is said as a fact ("14 is 7 times 2!"), so the
// child sees which tower was missing. Stopping a bug earns a coin.
// Tapping a tower again offers the other kinds and an upgrade (×2 → ×4:
// fewer numbers, harder hits). The last wave ends with a boss whose number
// is in two tables and needs both towers. ⏩ speeds a wave up.
// First a map is picked; winning with the castle standing opens the next
// and earns stars (saved per player). The score is the bugs stopped.
//   data: { skillId }
const BUGS = ['🐞', '🐛', '🐌', '🐜', '🪲'];
const BOSS = '🐛';
const BADGE = 23;
const MAX_DT = 0.05;
const SAY_GAP_MS = 2600;
const GO = { x: 1150, y: 235 };
const PREVIEW = { x: 48, y: 215, gap: 52 };
const TOWER_COLOURS = [0x4a6fe3, 0xff9a3d, 0x8e5ce0, 0x2fb36b];
// Each map's ground, path edge and path.
const LOOKS = [
  { ground: 0xbfe3a0, edge: 0xc9a86a, path: 0xecd39a },
  { ground: 0xf4e2b0, edge: 0xa86b38, path: 0xd39a5c },
  { ground: 0xe3eef7, edge: 0x9fb6cc, path: 0xffffff },
];

export default class NumberDefenseScene extends BaseScene {
  static key = 'NumberDefense';
  static plays = ['NumberDefense'];

  // The level's "15 is 3 times 5!" lines, loaded before it opens.
  static prepare({ skillId = 'math-defense' } = {}) {
    return allFacts(getLevel(getSkill(skillId).defenseLevel)).map((fact) => t('defense.sayFact', fact));
  }

  build({ skillId = 'math-defense' } = {}) {
    this.skill = getSkill(skillId);
    this.levelId = this.skill.defenseLevel || 'twoFive';
    this.level = getLevel(this.levelId);
    this.profileId = session.profile ? session.profile.id : null;
    this.saved = {};
    this.record = emptyRecord();
    this.match = null;
    this.mapIndex = 0;
    this.phase = 'maps';
    this.waveIndex = 0;
    this.upcoming = [];
    this.bugSprites = new Map();
    this.towerSprites = [];
    this.pads = [];
    this.menu = null;
    this.picker = null;
    this.saidAt = -Infinity;
    this.previewBadges = [];
    this.fast = false;
    this.toldUpgrade = false;
    this.opened = null;

    this.addBackdrop(LOOKS[0].ground);
    this.addBackButton();
    this.narrator = new Narrator(this, 660, 70, { width: 800, fontSize: 30 });
    this.addGameHeader(this.skill);
    // A tap on the grass closes the tower menu.
    this.input.on('pointerup', (pointer, over) => {
      if (this.menu && !over.length) this.closeMenu();
    });
    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 7000 });
    this.report({ step: 'loading' });
    const load = this.profileId ? loadDefense(this.profileId) : Promise.resolve({});
    load.then((saved) => {
      if (!this.sys.isActive()) return;
      this.saved = saved || {};
      this.record = { ...emptyRecord(), ...(this.saved[this.levelId] || {}) };
      this.showMaps();
    });
  }

  // ---- picking a map ----
  showMaps() {
    this.phase = 'maps';
    this.picker = this.add.container(0, 0);
    const cards = [];
    MAPS.forEach((map, i) => {
      const x = 300 + i * 340;
      const y = 430;
      const open = mapOpen(this.record, i);
      const look = LOOKS[i];
      const card = this.add.rectangle(x, y, 300, 250, look.ground).setRounded(28).setStrokeStyle(6, COLORS.white);
      card.setInteractive({ useHandCursor: true });
      card.on('pointerup', () => this.pickMap(i));
      this.tag(`map:${i}`, card);
      this.picker.add(card);
      cards.push(card);
      // The map's path, small.
      const g = this.add.graphics();
      const k = 0.2;
      const pts = map.path.map((p) => ({ x: x - 128 + Math.max(0, p.x) * k, y: y - 120 + p.y * k }));
      g.lineStyle(12, look.edge, 1).strokePoints(pts);
      g.lineStyle(7, look.path, 1).strokePoints(pts);
      map.pads.forEach((p) => g.fillStyle(0x9a9487, 1).fillCircle(x - 128 + p.x * k, y - 120 + p.y * k, 7));
      this.picker.add(g);
      this.picker.add(glyph(this, x + 110, y - 120 + map.path.at(-1).y * k - 10, '🏰', 30));
      const stars = this.record.stars[i] || 0;
      [0, 1, 2].forEach((s) => this.picker.add(glyph(this, x - 56 + s * 56, y + 82, '⭐', 40).setAlpha(s < stars ? 1 : 0.22)));
      if (!open) {
        this.picker.add(this.add.rectangle(x, y, 300, 250, 0x2d3142, 0.45).setRounded(28));
        this.picker.add(glyph(this, x, y - 10, '🔒', 72));
      }
    });
    popIn(this, cards, { stagger: 90 });
    this.narrator.say(t('defense.pickMap'), { force: true });
    this.hint.reset();
    this.report({ step: 'maps', open: MAPS.map((_, i) => mapOpen(this.record, i)), stars: [...this.record.stars] });
  }

  pickMap(i) {
    if (this.phase !== 'maps') return;
    if (!mapOpen(this.record, i)) {
      play(this, 'wrong', { volume: 0.35 });
      return;
    }
    play(this, 'ding', { volume: 0.4 });
    this.picker.destroy();
    this.picker = null;
    this.startMap(i);
  }

  startMap(i) {
    this.mapIndex = i;
    this.look = LOOKS[i];
    this.match = newGame(this.level, i);
    this.phase = 'build';
    this.waveIndex = 0;
    this.upcoming = waveNumbers(this.level, this.level.waves[0]);
    if (this.backdrop && this.backdrop.setFillStyle) this.backdrop.setFillStyle(this.look.ground);
    this.drawPath();
    const end = this.match.path.points.at(-1);
    this.castle = glyph(this, end.x + 42, end.y - 30, '🏰', 104).setDepth(2);
    this.heartIcon = glyph(this, end.x + 18, end.y - 110, '❤️', 30).setDepth(4);
    this.heartText = this.add.text(end.x + 38, end.y - 110, '', textStyle(28, COLORS.ink, { fontStyle: 'bold', stroke: '#ffffff', strokeThickness: 5 })).setOrigin(0, 0.5).setDepth(4);
    this.towerSprites = this.match.pads.map(() => null);
    this.pads = this.match.pads.map((pad, p) => {
      const stone = this.add.ellipse(pad.x, pad.y + 14, 92, 52, 0x9a9487).setStrokeStyle(4, 0x7a746a).setInteractive({ useHandCursor: true });
      this.add.ellipse(pad.x - 10, pad.y + 6, 40, 14, 0xffffff, 0.25);
      stone.on('pointerup', () => this.openMenu(p));
      this.tag(`pad:${p}`, stone);
      return stone;
    });
    this.go = new Button(this, GO.x, GO.y, { label: t('common.go'), width: 170, height: 76, fontSize: 32, color: COLORS.green, onTap: () => this.startNextWave() }).setDepth(10);
    this.tag('go', this.go);
    this.speedButton = new Button(this, GO.x + 30, GO.y, { label: '⏩', width: 110, height: 76, fontSize: 36, color: COLORS.primary, onTap: () => this.toggleSpeed() }).setDepth(10).setVisible(false);
    this.tag('speed', this.speedButton);

    const intro = this.levelId === 'tables' ? 'defense.introTables' : 'defense.introTwoFive';
    this.narrator.say(t(intro), { show: t('defense.instructions'), force: true });
    this.showPreview();
    this.updateCounter();
    this.hint.reset();
    this.report(this.snapshot());
  }

  // ---- the map ----
  drawPath() {
    const g = this.add.graphics();
    const points = this.match.path.points;
    const line = (width, color) => {
      g.lineStyle(width, color, 1);
      g.beginPath();
      // From far off the left edge, so wide screens show it coming in.
      g.moveTo(points[0].x - 600, points[0].y);
      points.forEach((p) => g.lineTo(p.x, p.y));
      g.strokePath();
      // Round the corners.
      points.slice(1, -1).forEach((p) => g.fillStyle(color, 1).fillCircle(p.x, p.y, width / 2));
    };
    line(78, this.look.edge);
    line(62, this.look.path);
  }

  towerColour(factor) {
    const base = this.level.factors.includes(factor) ? factor : factor / 2;
    return TOWER_COLOURS[Math.max(0, this.level.factors.indexOf(base)) % TOWER_COLOURS.length];
  }

  // A round stone tower with its times table on a flag; an upgraded one
  // has a gold top and a star.
  drawTower(p) {
    const pad = this.match.pads[p];
    const { factor, strong } = this.match.towers[p];
    if (this.towerSprites[p]) this.towerSprites[p].destroy();
    const tower = this.add.container(pad.x, pad.y).setDepth(3).setScale(1.3);
    const colour = this.towerColour(factor);
    tower.add(this.add.rectangle(0, -10, 58, 62, 0xd8d2c4).setStrokeStyle(4, 0x8d8576));
    tower.add(this.add.rectangle(0, -46, 70, 18, strong ? COLORS.yellow : 0xc4bcab).setStrokeStyle(4, strong ? COLORS.orange : 0x8d8576));
    tower.add(this.add.circle(0, -12, 26, colour).setStrokeStyle(4, strong ? COLORS.yellow : 0xffffff));
    tower.add(this.add.text(0, -12, `×${factor}`, popStyle(factor >= 10 ? 21 : 26, COLORS.white)).setOrigin(0.5));
    if (strong) tower.add(glyph(this, 24, -58, '⭐', 20));
    this.towerSprites[p] = tower;
    popIn(this, tower);
  }

  // ---- building ----
  // The kinds a stone offers: every tower for an empty stone; for a built
  // one the other kinds and, once, its upgrade (×2 → ×4).
  menuOptions(p) {
    const now = this.match.towers[p];
    if (!now) return this.level.factors.map((factor) => ({ factor, up: false }));
    const up = now.strong ? null : upgradeOf(now.base);
    const others = this.level.factors.filter((f) => f !== now.factor && f !== up).map((factor) => ({ factor, up: false }));
    return up ? [...others, { factor: up, up: true }] : others;
  }

  openMenu(p) {
    if (this.phase === 'done' || this.phase === 'maps') return;
    this.closeMenu();
    this.hint.reset();
    const pad = this.match.pads[p];
    const options = this.menuOptions(p);
    const above = pad.y > 320;
    const y = above ? pad.y - 104 : pad.y + 112;
    const gap = 88;
    const span = gap * (options.length - 1);
    const left = Math.min(1240 - span - 40, Math.max(56, pad.x - span / 2));
    this.menu = this.add.container(0, 0).setDepth(20);
    this.menuPad = p;
    const back = this.add.rectangle(left + span / 2, y + 8, span + 100, 110, 0xffffff, 0.94).setRounded(26).setStrokeStyle(4, 0x8d8576);
    back.setInteractive(); // keeps taps on the panel from closing it
    this.menu.add(back);
    options.forEach(({ factor, up }, k) => {
      const x = left + k * gap;
      const cost = priceOf(this.match, p, factor);
      const affordable = cost !== null && this.match.coins >= cost;
      const circle = this.add.circle(x, y - 6, 36, this.towerColour(factor)).setStrokeStyle(4, up ? COLORS.yellow : 0xffffff);
      circle.setAlpha(affordable ? 1 : 0.45).setInteractive({ useHandCursor: true });
      circle.on('pointerup', () => this.choose(p, factor));
      this.tag(up ? 'upgrade' : `build:${factor}`, circle);
      this.menu.add(circle);
      this.menu.add(this.add.text(x, y - 6, `×${factor}`, popStyle(factor >= 10 ? 22 : 28, COLORS.white)).setOrigin(0.5));
      if (up) this.menu.add(glyph(this, x + 28, y - 36, '⬆️', 24));
      this.menu.add(this.add.text(x + 4, y + 42, `${cost}`, textStyle(20, COLORS.ink, { fontStyle: 'bold' })).setOrigin(0, 0.5));
      this.menu.add(glyph(this, x - 10, y + 42, '🪙', 18));
    });
    popIn(this, this.menu, { duration: 200 });
    if (this.match.towers[p] && !this.match.towers[p].strong && !this.toldUpgrade) {
      this.toldUpgrade = true;
      this.narrator.say(t('defense.upgrade'));
    }
    this.report({ menu: p, options: options.map((o) => o.factor) });
  }

  closeMenu() {
    if (this.menu) this.menu.destroy();
    this.menu = null;
    this.menuPad = null;
    this.report({ menu: null });
  }

  choose(p, factor) {
    if (!build(this.match, p, factor)) {
      play(this, 'wrong', { volume: 0.35 });
      pulse(this, this.headerCounter, { to: 1.2 });
      return;
    }
    play(this, this.match.towers[p].strong ? 'star' : 'ding', { volume: 0.4 });
    this.drawTower(p);
    this.closeMenu();
    this.updateCounter();
    this.report(this.snapshot());
  }

  // ---- waves ----
  showPreview() {
    this.previewBadges.forEach((b) => b.destroy());
    const last = this.upcoming.length - 1;
    const boss = this.level.waves[this.waveIndex].boss;
    this.previewBadges = this.upcoming.map((number, i) => this.makeBadge(PREVIEW.x + i * PREVIEW.gap + (boss && i === last ? 10 : 0), PREVIEW.y, number, { boss: boss && i === last }).setDepth(4));
    popIn(this, this.previewBadges, { stagger: 40 });
  }

  makeBadge(x, y, number, { shield = false, boss = false } = {}) {
    const badge = this.add.container(x, y);
    if (shield) badge.add(this.add.circle(0, 0, BADGE + 7, 0x6bc2ec).setStrokeStyle(3, 0xffffff));
    if (boss) badge.add(this.add.circle(0, 0, BADGE + 9, COLORS.red).setStrokeStyle(3, 0xffffff));
    badge.add(this.add.circle(0, 0, BADGE, 0xffffff).setStrokeStyle(4, COLORS.ink));
    badge.add(this.add.text(0, 1, String(number), popStyle(number >= 100 ? 18 : 22, COLORS.ink, { strokeThickness: 0 })).setOrigin(0.5));
    return badge;
  }

  startNextWave() {
    if (this.phase !== 'build') return;
    this.closeMenu();
    this.phase = 'wave';
    this.go.setVisible(false);
    this.speedButton.setVisible(true);
    startWave(this.match, this.level, this.waveIndex, this.upcoming);
    this.previewBadges.forEach((b, i) => this.tweens.add({ targets: b, alpha: 0, x: b.x - 30, delay: i * 30, duration: 200, onComplete: () => b.destroy() }));
    this.previewBadges = [];
    this.narrator.say(t('defense.waveStart'), { force: true });
    this.hint.reset();
    this.updateCounter();
    this.report(this.snapshot());
  }

  toggleSpeed() {
    this.fast = !this.fast;
    this.speedButton.setLabel(this.fast ? '▶️' : '⏩');
    this.speedButton.setColor(this.fast ? COLORS.orange : COLORS.primary);
    this.report({ fast: this.fast });
  }

  update(time, delta) {
    if (!this.built || this.phase !== 'wave') return;
    let left = (delta / 1000) * this.time.timeScale * (this.fast ? 2 : 1);
    while (left > 0 && this.phase === 'wave') {
      const dt = Math.min(MAX_DT, left);
      left -= dt;
      step(this.match, dt).forEach((event) => this.handle(event));
    }
    this.match.bugs.forEach((bug) => {
      const sprite = this.bugSprites.get(bug.id);
      if (!sprite) return;
      const p = pointAt(this.match.path, bug.distance);
      const ahead = pointAt(this.match.path, bug.distance + 4);
      sprite.setPosition(p.x, p.y);
      // Bug pictures face left: turn them while they walk right.
      if (Math.abs(ahead.x - p.x) > 0.5) sprite.critter.setFlipX(ahead.x > p.x);
    });
    if (castleFell(this.match)) this.lose();
    else if (waveOver(this.match)) this.endWave();
  }

  handle(event) {
    if (event.type === 'spawn') return this.spawn(event.bug);
    if (event.type === 'hit') return this.zap(event);
    if (event.type === 'leak') return this.leak(event);
    return null;
  }

  spawn(bug) {
    const p = pointAt(this.match.path, 0);
    const sprite = this.add.container(p.x, p.y).setDepth(bug.boss ? 6 : 5);
    sprite.critter = glyph(this, 0, bug.boss ? 2 : 6, bug.boss ? BOSS : BUGS[bug.id % BUGS.length], bug.boss ? 92 : 50);
    sprite.badge = this.makeBadge(0, bug.boss ? -66 : -42, bug.number, { shield: bug.hp > 1 && !bug.boss, boss: bug.boss });
    sprite.add([sprite.critter, sprite.badge]);
    if (bug.boss) {
      // Two empty slots, filled with each tower kind that hits it.
      sprite.slots = [-26, 26].map((dx) => {
        const slot = this.add.circle(dx, -108, 18, 0xffffff, 0.8).setStrokeStyle(3, COLORS.red);
        sprite.add(slot);
        return slot;
      });
      speak(t('defense.boss'));
      this.report({ boss: bug.number });
    }
    this.bugSprites.set(bug.id, sprite);
  }

  zap({ pad, bug, factor, stopped }) {
    const sprite = this.bugSprites.get(bug.id);
    if (!sprite) return;
    const from = this.match.pads[pad];
    const colour = this.towerColour(factor);
    const strong = this.match.towers[pad] && this.match.towers[pad].strong;
    const bolt = this.add.graphics().setDepth(7);
    bolt.lineStyle(strong ? 11 : 7, colour, 0.9).lineBetween(from.x, from.y - 40, sprite.x, sprite.y);
    bolt.lineStyle(3, strong ? COLORS.yellow : 0xffffff, 1).lineBetween(from.x, from.y - 40, sprite.x, sprite.y);
    this.tweens.add({ targets: bolt, alpha: 0, duration: 220, onComplete: () => bolt.destroy() });
    const fact = this.add.text(sprite.x, sprite.y - (bug.boss ? 136 : 92), `${factor} × ${bug.number / factor}`, popStyle(28, COLORS.white, { stroke: '#2d3142', strokeThickness: 6 })).setOrigin(0.5).setDepth(8);
    this.tweens.add({ targets: fact, y: fact.y - 40, alpha: 0, delay: 500, duration: 500, onComplete: () => fact.destroy() });
    if (!stopped) {
      if (bug.boss) {
        const slot = sprite.slots[bug.hitBy.length - 1];
        slot.setFillStyle(colour, 1);
        sprite.add(this.add.text(slot.x, slot.y, `×${factor}`, popStyle(14, COLORS.white)).setOrigin(0.5));
      } else {
        // The shield breaks.
        sprite.badge.destroy();
        sprite.badge = this.makeBadge(0, -42, bug.number);
        sprite.add(sprite.badge);
      }
      play(this, 'ding', { volume: 0.25, detune: -300 });
      return;
    }
    play(this, 'correct', { volume: 0.35 });
    this.bugSprites.delete(bug.id);
    celebrate(this, sprite.x, sprite.y, { count: bug.boss ? 30 : 12 });
    const coin = glyph(this, sprite.x, sprite.y - 20, '🪙', 30).setDepth(8);
    this.tweens.add({ targets: coin, x: 1180, y: 150, scale: coin.scale * 0.6, duration: 600, ease: 'Quad.easeIn', onComplete: () => coin.destroy() });
    this.tweens.add({ targets: sprite, scale: 0, angle: 180, duration: 260, onComplete: () => sprite.destroy() });
    this.updateCounter();
    this.report({ stopped: this.match.stopped, coins: this.match.coins });
  }

  // A bug got to the castle: the castle wobbles, a heart goes, and the
  // narrator says the fact for a tower that would have stopped it (one not
  // built yet if any).
  leak({ bug }) {
    const sprite = this.bugSprites.get(bug.id);
    this.bugSprites.delete(bug.id);
    if (sprite) this.tweens.add({ targets: sprite, alpha: 0, scale: 0.4, duration: 250, onComplete: () => sprite.destroy() });
    oops(this, this.castle.x, this.castle.y, { shake: false });
    play(this, 'wrong', { volume: 0.3 });
    this.tweens.add({ targets: this.castle, angle: 6, yoyo: true, repeat: 2, duration: 70 });
    pulse(this, this.heartText, { to: 1.4 });
    this.updateCounter();
    const built = this.match.towers.filter(Boolean).map((tower) => tower.base);
    const options = factorsFor(this.level, bug.number);
    const a = options.find((f) => !built.includes(f)) ?? options[0];
    this.lastLeak = { number: bug.number, a };
    if (this.time.now - this.saidAt > SAY_GAP_MS && !castleFell(this.match)) {
      this.saidAt = this.time.now;
      speak(t('defense.sayFact', { number: bug.number, a, b: bug.number / a }));
    }
    this.report({ leaked: this.match.leaked, hearts: this.match.hearts, lastLeak: this.lastLeak });
  }

  endWave() {
    this.waveIndex += 1;
    if (this.waveIndex >= this.level.waves.length) return this.win();
    this.phase = 'build';
    this.upcoming = waveNumbers(this.level, this.level.waves[this.waveIndex]);
    this.showPreview();
    this.speedButton.setVisible(false);
    this.go.setVisible(true);
    popIn(this, this.go);
    this.narrator.say(t('defense.waveDone'), { force: true });
    this.hint.reset();
    this.updateCounter();
    this.report(this.snapshot());
    return null;
  }

  updateCounter() {
    this.setCounter(Math.min(this.waveIndex + 1, this.level.waves.length), this.level.waves.length, this.match.coins, '🪙');
    this.heartText.setText(String(this.match.hearts));
  }

  hintPoint() {
    if (this.phase === 'maps') {
      const open = MAPS.map((_, i) => i).filter((i) => mapOpen(this.record, i));
      return { x: 300 + open[open.length - 1] * 340, y: 430 };
    }
    if (this.phase !== 'build' || this.menu) return null;
    const empty = bestEmptyPad(this.match);
    if (!this.match.towers.some(Boolean) && empty !== null) return { x: this.match.pads[empty].x, y: this.match.pads[empty].y };
    return { x: GO.x, y: GO.y };
  }

  // ---- the end ----
  // The castle fell: no stars; the round ends with the bugs stopped so far.
  lose() {
    this.phase = 'done';
    this.speedButton.setVisible(false);
    this.tweens.add({ targets: this.castle, angle: 80, y: this.castle.y + 30, alpha: 0.5, duration: 600, ease: 'Quad.easeIn' });
    this.narrator.say(t('defense.castleFell'), { force: true });
    this.finish(0, 3200);
  }

  win() {
    this.phase = 'done';
    this.speedButton.setVisible(false);
    const stars = starsFor(this.match);
    const shown = [0, 1, 2].map((s) => glyph(this, 540 + s * 100, 400, '⭐', 80).setDepth(30).setAlpha(s < stars ? 1 : 0.25));
    popIn(this, shown, { stagger: 180 });
    play(this, 'star');
    this.finish(stars, 2600);
    return null;
  }

  finish(stars, wait) {
    const { record, opened } = recordRound(this.record, this.mapIndex, stars);
    this.record = record;
    this.opened = opened;
    if (this.profileId) saveDefense(this.profileId, { ...this.saved, [this.levelId]: record });
    if (opened !== null) this.time.delayedCall(900, () => this.narrator.say(t('defense.newMap'), { force: true }));
    this.report({ ...this.snapshot(), roundStars: stars, opened });
    this.time.delayedCall(wait, () => this.finishRound(this.skill.id, this.match.stopped, this.match.total));
  }

  snapshot() {
    const m = this.match;
    return {
      step: this.phase,
      level: this.levelId,
      map: this.mapIndex,
      factors: [...this.level.factors],
      wave: this.waveIndex,
      waves: this.level.waves.length,
      next: this.phase === 'build' ? [...this.upcoming] : [],
      coins: m.coins,
      hearts: m.hearts,
      maxHearts: HEARTS,
      towers: m.towers.map((tower) => (tower ? tower.factor : null)),
      strong: m.towers.map((tower) => Boolean(tower && tower.strong)),
      stopped: m.stopped,
      leaked: m.leaked,
      total: m.total,
      fast: this.fast,
      stars: [...this.record.stars],
      pathLength: Math.round(makePath(MAPS[this.mapIndex].path).length),
    };
  }
}
