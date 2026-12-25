import BaseScene, { SAFE } from '../ui/BaseScene';
import Button from '../ui/Button';
import StarRow from '../ui/StarRow';
import { art, glyph } from '../ui/Art';
import { drawIsland } from '../ui/IslandArt';
import { COLORS, colorOf, textStyle } from '../ui/theme';
import { earnStickers, session } from '../services/session';
import { speak } from '../services/speech';
import { play } from '../services/audio';
import { getRecord, missingPrereqs, recommendNextSkill, skillStars } from '../logic/progress';
import { islandComplete, pageOf, pathPages, pathStops, stopStatus } from '../logic/islandPath';
import { profileBand } from '../logic/profiles';
import { isAvailable, skillScene } from '../logic/skillRoutes';
import { getSubject } from '../curriculum/subjects';
import { AGE_BANDS } from '../curriculum/ageBands';
import { skillsFor } from '../curriculum/skills';
import { list, t } from '../i18n/index';
import { skillTitle, subjectName } from '../i18n/names';

const STOP_RADIUS = 50;
const ROAD = 0xe9cf96;

// An island: a winding road of stops, one per skill of an age band, ending
// in a treasure chest that opens once every stop is passed. The child's
// avatar waits at the next stop to play. Children start on their own band
// and can peek at the others. A stop opens once its prerequisites are
// passed. An open island (Kitchen Cove) has every skill for every age.
// A long path is split into pages (logic/islandPath.js pathPages), turned
// with big arrows at the sides; it opens on the page of the next stop.
//   data: { subjectId, bandId, page }
export default class IslandScene extends BaseScene {
  static key = 'Island';

  // Each island has its own painted close-up (backdrops/Island-<subject>).
  static backdropName({ subjectId } = {}) {
    return `Island-${subjectId}`;
  }

  build({ subjectId, bandId, page }) {
    if (this.timeUpGate()) return;
    this.subject = getSubject(subjectId);
    this.bandId = bandId || profileBand(session.profile).id;
    const color = colorOf(this.subject.color);
    // The painted island, or the drawn one when there's no picture.
    this.addBackdrop(COLORS.sea);
    this.painted = this.backdrop.type === 'Image';
    if (!this.painted) drawIsland(this, SAFE.width / 2, 445, { width: 1230, height: 470, seed: 7, land: colorOf(this.subject.light) });
    this.addBackButton();
    this.add.text(SAFE.width / 2, 60, t('island.title', { emoji: this.subject.emoji, name: subjectName(this.subject) }), textStyle(48, color, { stroke: '#ffffff', strokeThickness: 8 })).setOrigin(0.5);
    // An open island shows every skill to every age, so it has no age pills.
    (this.subject.open ? [] : AGE_BANDS).forEach((band, i) => {
      const selected = band.id === this.bandId;
      const pill = new Button(this, SAFE.width / 2 + (i - 1.5) * 190, 140, {
        label: t('island.ages', { emoji: band.emoji, min: band.minAge, max: band.maxAge }),
        width: 170,
        height: 60,
        fontSize: 26,
        color: selected ? colorOf(band.color) : COLORS.white,
        textColor: selected ? COLORS.white : colorOf(band.color),
        onTap: () => this.swap('Island', { subjectId, bandId: band.id }),
      });
      this.tag(`band:${band.id}`, pill.box);
    });
    this.message = this.add.text(SAFE.width / 2, 690, '', textStyle(26, COLORS.ink, { backgroundColor: '#ffffffcc', padding: { x: 12, y: 4 } })).setOrigin(0.5).setVisible(false);

    this.skills = skillsFor({ subject: subjectId, band: this.bandId });
    const next = recommendNextSkill(this.skills.filter((skill) => isAvailable(skill)), session.progress);
    const pages = pathPages(this.skills.length);
    const nextIndex = next ? this.skills.indexOf(next) : -1;
    const nextPage = nextIndex < 0 ? pages.length - 1 : pageOf(nextIndex, pages);
    this.page = Number.isInteger(page) && page >= 0 && page < pages.length ? page : nextPage;
    const { start, end } = pages[this.page];
    const last = this.page === pages.length - 1;
    const paged = pages.length > 1;
    // A paged island leaves room at the sides for the page arrows.
    const { stops, chest } = pathStops(end - start, { top: 330, bottom: 540, ...(paged ? { left: 190, right: 1090 } : {}) });
    this.drawRoad(last ? [...stops, chest] : stops);
    const report = this.skills.map((skill, i) => {
      const stop = stopStatus(skill, session.progress);
      if (i >= start && i < end) this.drawStop(skill, stops[i - start], stop, next && next.id === skill.id);
      // `status` as a child can use it: 'ready' (open to play), 'locked' or 'soon'.
      const status = stop === 'passed' || stop === 'mastered' ? 'ready' : stop;
      return { id: skill.id, status, stop, stars: skillStars(getRecord(session.progress, skill.id)), page: pageOf(i, pages) };
    });
    this.complete = islandComplete(this.skills, session.progress);
    if (last) this.drawChest(chest);
    if (!next && last) this.placeAvatar(chest);
    if (paged) this.drawPager(pages.length, nextPage);
    this.report({ subject: subjectId, band: this.bandId, skills: report, next: next ? next.id : null, complete: this.complete, page: this.page, pages: pages.length });
  }

  // Big arrows at the sides and a dot per page under the age pills. The
  // arrow towards the page with the next stop to play pulses.
  drawPager(count, nextPage) {
    const arrow = (x, emoji, to, name) => {
      const disc = this.add.circle(x, 435, 46, COLORS.white, 0.95).setStrokeStyle(5, colorOf(this.subject.color));
      const icon = glyph(this, x, 435, emoji, 46);
      disc.setInteractive({ useHandCursor: true });
      disc.on('pointerup', () => this.turnTo(to));
      // Each grows from its own scale (a picture glyph isn't drawn at scale 1).
      const scaleBy = (factor, more) => [disc, icon].forEach((target) => this.tweens.add({ targets: target, scale: target.scale * factor, ...more }));
      disc.on('pointerdown', () => scaleBy(0.9, { duration: 70, yoyo: true }));
      this.tag(name, disc);
      if ((to < this.page && nextPage < this.page) || (to > this.page && nextPage > this.page)) scaleBy(1.12, { duration: 600, yoyo: true, repeat: -1 });
    };
    if (this.page > 0) arrow(64, '⬅️', this.page - 1, 'island:page-back');
    if (this.page < count - 1) arrow(SAFE.width - 64, '➡️', this.page + 1, 'island:page-on');
    for (let i = 0; i < count; i++) {
      const dot = this.add.circle(SAFE.width / 2 + (i - (count - 1) / 2) * 44, 212, i === this.page ? 13 : 10, i === this.page ? colorOf(this.subject.color) : COLORS.white).setStrokeStyle(3, colorOf(this.subject.color));
      dot.setInteractive({ useHandCursor: true });
      dot.on('pointerup', () => this.turnTo(i));
      this.tag(`island:page:${i}`, dot);
    }
  }

  turnTo(page) {
    play(this, 'tap');
    this.swap('Island', { ...this.startData, page });
  }

  // A sandy road through the stops, with a dashed middle line. On a painted
  // island it gets a soft light edge, so it stands out from the ground.
  drawRoad(points) {
    const road = this.add.graphics();
    if (this.painted) {
      road.lineStyle(46, COLORS.white, 0.55);
      road.beginPath();
      points.forEach(({ x, y }, i) => (i ? road.lineTo(x, y) : road.moveTo(x, y)));
      road.strokePath();
      road.fillStyle(COLORS.white, 0.55);
      points.forEach(({ x, y }) => road.fillCircle(x, y, 23));
    }
    road.lineStyle(34, ROAD, 1);
    road.beginPath();
    points.forEach(({ x, y }, i) => (i ? road.lineTo(x, y) : road.moveTo(x, y)));
    road.strokePath();
    road.fillStyle(ROAD, 1);
    points.forEach(({ x, y }) => road.fillCircle(x, y, 17));
    road.fillStyle(COLORS.white, 0.8);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const dashes = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / 34);
      for (let d = 1; d < dashes; d++) road.fillCircle(a.x + ((b.x - a.x) * d) / dashes, a.y + ((b.y - a.y) * d) / dashes, 4);
    }
  }

  drawStop(skill, { x, y }, stop, isNext) {
    const color = colorOf(this.subject.color);
    const done = stop === 'passed' || stop === 'mastered';
    const closed = stop === 'locked' || stop === 'soon';
    if (isNext) {
      const ring = this.add.circle(x, y, STOP_RADIUS + 12, COLORS.yellow, 0.9);
      this.tweens.add({ targets: ring, scale: 1.12, alpha: 0.5, duration: 700, yoyo: true, repeat: -1 });
      this.placeAvatar({ x, y });
    }
    const circle = this.add.circle(x, y, STOP_RADIUS, done ? color : closed ? 0xe4e4e4 : COLORS.white).setStrokeStyle(6, stop === 'mastered' ? 0xf2b441 : closed ? 0xbdbdbd : color);
    circle.setInteractive({ useHandCursor: true });
    circle.on('pointerup', () => this.open(skill, stop));
    circle.on('pointerdown', () => this.tweens.add({ targets: circle, scale: 0.92, duration: 70, yoyo: true }));
    this.tag(`skill:${skill.id}`, circle);
    art(this, x, y, { key: `skills/${skill.id}`, emoji: skill.emoji, size: 52 }).setAlpha(closed ? 0.45 : 1);
    // On a painted island the name sits on a soft white label, to stay readable.
    const label = this.painted ? { backgroundColor: '#ffffffd9', padding: { x: 8, y: 2 } } : { stroke: '#ffffff', strokeThickness: 4 };
    this.add.text(x, y + STOP_RADIUS + 22, skillTitle(skill), textStyle(18, closed ? COLORS.gray : COLORS.ink, { wordWrap: { width: 170 }, align: 'center', ...label })).setOrigin(0.5, 0);
    if (stop === 'locked') glyph(this, x + 36, y - 36, '🔒', 28);
    if (stop === 'soon') glyph(this, x + 36, y - 36, '🚧', 28);
    if (stop === 'mastered') glyph(this, x + 38, y - 38, '🏅', 30);
    if (done) new StarRow(this, x, y - STOP_RADIUS - 16, skillStars(getRecord(session.progress, skill.id)), 22);
  }

  // The child's avatar, hopping gently beside a stop.
  placeAvatar({ x, y }) {
    const avatar = glyph(this, x - 62, y - 50, session.profile.avatar, 50).setDepth(5);
    this.tweens.add({ targets: avatar, y: y - 62, duration: 480, yoyo: true, repeat: -1, ease: 'Quad.easeOut' });
  }

  drawChest({ x, y }) {
    const key = `${this.subject.id}-${this.bandId}`;
    const opened = (session.profile.stickers || []).some((s) => s.key === `chest:${key}`);
    this.add.circle(x, y, STOP_RADIUS + 6, this.complete ? 0xffe08a : 0xf3e6c4).setStrokeStyle(5, 0xc9873a);
    this.chest = this.chestPicture(x, y, opened);
    if (this.complete && !opened) this.tweens.add({ targets: this.chest, angle: { from: -8, to: 8 }, duration: 300, yoyo: true, repeat: -1 });
    const zone = this.add.zone(x, y, (STOP_RADIUS + 10) * 2, (STOP_RADIUS + 10) * 2).setInteractive({ useHandCursor: true });
    zone.on('pointerup', () => this.openChest(key));
    this.tag('chest', zone);
  }

  // A treasure chest picture (ui/chest-closed, ui/chest-open), or 🎁 / 👑.
  chestPicture(x, y, opened) {
    return opened ? art(this, x, y, { key: 'ui/chest-open', emoji: '👑', size: 70 }) : art(this, x, y, { key: 'ui/chest-closed', emoji: '🎁', size: 64 });
  }

  async openChest(key) {
    if (!this.complete) {
      this.say(t('island.chestLocked'));
      return;
    }
    const earned = await earnStickers([{ kind: 'chest', ref: key }]);
    if (!this.sys.isActive()) return;
    this.tweens.killTweensOf(this.chest);
    this.chest.setAngle(0);
    if (earned.length) {
      play(this, 'correct');
      this.chest.destroy();
      this.chest = this.chestPicture(this.chest.x, this.chest.y, true);
      this.celebrate(this.chest.x, this.chest.y);
      this.say(t('island.chestSticker', { emoji: earned[0].emoji }), t('island.chestSay'));
    } else {
      this.say(t('island.chestOpened'), t('island.chestSay'));
    }
    this.report({ chest: earned.length ? 'opened' : 'already', sticker: earned.length ? earned[0].emoji : null });
  }

  celebrate(x, y) {
    ['⭐', '✨', '🎉', '💎', '⭐', '✨'].forEach((emoji, i) => {
      const spark = glyph(this, x, y, emoji, 34).setDepth(10);
      const angle = (i / 6) * Math.PI * 2;
      this.tweens.add({ targets: spark, x: x + Math.cos(angle) * 110, y: y + Math.sin(angle) * 90, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => spark.destroy() });
    });
  }

  say(line, spoken = line) {
    this.message.setText(line).setVisible(true);
    speak(spoken, { force: true });
    this.report({ message: line });
  }

  open(skill, stop) {
    if (stop !== 'locked' && stop !== 'soon') {
      const { key, data } = skillScene(skill);
      this.go(key, data);
      return;
    }
    this.say(stop === 'locked' ? t('island.firstPlay', { skills: list(missingPrereqs(skill, session.progress).map(skillTitle)) }) : t('island.comingSoon', { title: skillTitle(skill) }));
  }
}
