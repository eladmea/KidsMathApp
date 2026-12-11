import Phaser from 'phaser';
import BaseScene from '../ui/BaseScene';
import Narrator from '../ui/Narrator';
import Button from '../ui/Button';
import DragTray from '../ui/DragTray';
import { DragSurface } from '../ui/PaintLayer';
import { IdleHint } from '../ui/HintArrow';
import { art, glyph } from '../ui/Art';
import { celebrate, oops, popIn, pulse } from '../ui/Juice';
import { COLORS, textStyle } from '../ui/theme';
import { drawAppliance, drawCounter, drawCupboard, drawFridge, drawSink, food } from '../ui/KitchenArt';
import { Jug, Scale } from '../ui/KitchenGauges';
import Blender from '../ui/Blender';
import { CUT_MS, crackEgg, cut, grating, mixing } from '../ui/KitchenPrep';
import { session } from '../services/session';
import { play } from '../services/audio';
import { content } from '../content/index';
import { profileBand } from '../logic/profiles';
import { CUSTOMERS } from '../logic/writingGames';
import {
  GROWN_UP,
  POINTS_PER_RECIPE,
  TIMED,
  TOOLS,
  addScoop,
  bestTool,
  dressSpot,
  familyOf,
  gaugeAxis,
  gatherCheck,
  gatherDone,
  isMeasured,
  keptIn,
  kitchenLevel,
  levelRecipe,
  leftovers,
  measureStatus,
  measured,
  pantryStock,
  pickCleanup,
  inBowl,
  prepKind,
  shoppingList,
  stackCheck,
  startMeasure,
  target,
  timerStep,
  toolsFor,
  undoScoop,
  usedTools,
} from '../logic/kitchen';
import { RECIPES, getRecipe } from '../logic/recipes/index';
import { getSkill } from '../curriculum/skills';
import { isRtl, t } from '../i18n/index';

// Kitchen Cove: cook one healthy recipe from a recipe card.
//   wash hands -> gather (fridge and cupboard -> counter) -> measure (cups,
//   spoons, the jug in ml, the scale in grams) -> prepare (crack, stir, cut,
//   shape...) -> cook (the blender, or a grown-up and a timer) -> one
//   clean-up job (while it cooks) -> serve and decorate.
// The child's age band sets the level (logic/kitchen.js LEVELS): younger
// children are handed the right tool and their measuring stops by itself;
// older ones choose tools, tap ✓, and measure with fewer of them.
// Points (out of 4): gathering and measuring without a mistake, the clean-up
// job, and serving right.
//   data: { skillId }

// Pictures of the measuring tools (src/assets/images/kitchen/), with emoji
// to fall back on; a tablespoon is drawn bigger than a teaspoon.
const TOOL_PICTURES = {
  cup: { key: 'kitchen/cup', emoji: '🥛', size: 34 },
  spoon: { key: 'kitchen/spoon', emoji: '🥄', size: 36 },
  jug: { key: 'kitchen/jug', emoji: '🫙', size: 34 },
  scale: { key: 'kitchen/scale', emoji: '⚖️', size: 34 },
};
const TOOL_SIZES = { halfCup: 0.85, quarterCup: 0.7, tsp: 0.8, halfTsp: 0.65 };
const STATIONS = ['wash', 'gather', 'measure', 'prep', 'cook', 'clean', 'serve'];
const CARD = { x: 20, y: 192, width: 290, height: 510 };
const STAGE_X = 800;
const COUNTER_TOP = 540;
const FRIDGE_AT = { x: 455, y: 400 };
const CUPBOARD_AT = { x: 800, y: 310 };
const SINK_AT = { x: 800, y: 360 };
// Where thrown dishes land in the sink picture, from its middle.
const SINK_BASIN = { x: 0, y: 10 };
// The sink for washing hands: drawn big, the tap's water falling on the hands.
const SINK_WASH = { y: 440, scale: 1.55, waterX: 803, waterTop: 300, handsY: 450, meterY: 620 };
const CORNER = { x: 1150, y: 300 };
const RUB_GOAL = 1600;
// The wipe job's spills: where, and their colour (juice, batter, cocoa).
const DIRT = [
  [470, COUNTER_TOP + 60, 0xc9783a],
  [640, COUNTER_TOP + 120, 0xb5652b],
  [800, COUNTER_TOP + 55, 0xd9a441],
  [960, COUNTER_TOP + 125, 0xc9783a],
  [1120, COUNTER_TOP + 65, 0xa8662f],
];
// How far the sponge rubs over a spill to clean it (game pixels).
const WIPE_PER_SPOT = 260;
const HOLD_MS = 1800;
const COOK_MS = 14000;
const SERVE_MS = 2600;
const ITEM = 56;
// Dressing the smoothie: the glass standing on the counter (its picture's
// glass is this much of the picture's width and height), the row of
// choices under it, and what is drawn in front of what.
const DRESS = { x: 760, y: 412, size: 280, glass: { width: 0.55, height: 0.955 }, cardsY: 650 };
const DRESS_DEPTH = { back: 1, cup: 2, cap: 3, rim: 4, top: 5 };

export default class KitchenScene extends BaseScene {
  static key = 'Kitchen';
  static plays = ['Kitchen'];

  // Only this recipe's recordings are downloaded before the scene opens (a
  // group per recipe, see services/voiceLines.js), the first lines first.
  static voiceGroups({ skillId = 'kitchen-smoothie' } = {}) {
    return [`say:kitchen:${recipeOf(skillId).id}`];
  }

  static prepare({ skillId = 'kitchen-smoothie' } = {}) {
    const words = content('kitchen');
    return [words.say.kitchen.intro({ dish: words.DISHES[recipeOf(skillId).id] }), words.say.kitchen.wash()];
  }

  build({ skillId = 'kitchen-smoothie' } = {}) {
    this.skill = getSkill(skillId);
    this.level = kitchenLevel(profileBand(session.profile).id);
    // The oldest children cook for a party: everything doubled.
    this.recipe = levelRecipe(recipeOf(skillId), this.level);
    this.words = content('kitchen');
    this.points = 0;
    this.station = null;
    this.stageObjects = [];
    this.cardRows = {};
    this.counter = {};
    this.counterSlots = {};
    this.mistakes = { gather: 0, measure: 0, serve: 0 };
    this.measures = [];
    this.measure = null;
    this.prepIndex = 0;
    this.progress = 0;
    this.rubbed = 0;
    this.timerMinutes = 0;
    this.cooking = null;
    this.cookTimer = null;
    this.blender = null;
    this.dressed = [];
    this.dressDone = null;
    this.choiceCards = null;
    this.cup = null;
    this.instrument = null;
    this.measureBowl = null;
    this.leftovers = [];
    this.dishes = [];
    this.crumbs = [];
    this.sponge = null;
    this.spongeScale = 1;
    this.cornerDial = null;
    this.holdEvent = null;
    this.measureObjects = [];
    this.prepObjects = [];
    this.focus = null;
    this.cookFocus = null;
    this.cleanFocus = null;
    this.serveFocus = null;
    this.cleanupJob = pickCleanup(KitchenScene.lastCleanup);
    KitchenScene.lastCleanup = this.cleanupJob;
    this.cleanLeft = 0;
    this.cleaned = false;
    this.ding = false;
    this.selected = null;
    this.placed = [];
    this.surface = null;
    this.tray = null;
    this.holding = null;
    this.friendEmoji = CUSTOMERS[Math.floor(Math.random() * CUSTOMERS.length)].emoji;

    this.bg = this.addBackdrop(0xfdf0e2);
    this.tiles = this.add.graphics();
    this.addBackButton();
    this.narrator = new Narrator(this, 690, 70, { width: 820, fontSize: 26 });
    this.addGameHeader(this.skill);
    this.showPoints();
    this.buildStepper();
    this.buildCard();
    this.hint = new IdleHint(this, () => this.hintPoint(), { delay: 7000 });
    this.say([this.words.say.kitchen.intro({ dish: this.words.DISHES[this.recipe.id] }), this.recipe.factor > 1 ? this.words.say.kitchen.party() : null]);
    this.time.delayedCall(400, () => this.startWash());
  }

  layout() {
    const v = this.view;
    // Wall tiles behind everything.
    this.tiles.clear().fillStyle(0xf6e3cf, 1);
    for (let y = Math.floor(v.y / 60) * 60; y < v.bottom; y += 60) for (let x = Math.floor(v.x / 60) * 60 + ((y / 60) % 2) * 30; x < v.right; x += 60) this.tiles.fillRect(x + 2, y + 2, 26, 26);
  }

  // ---- the frame: stations along the top, the recipe card on the left ----
  buildStepper() {
    // Read in order, so right to left in Hebrew.
    this.steps = STATIONS.map((id, i) => {
      const x = isRtl() ? 420 + (STATIONS.length - 1 - i) * 98 : 420 + i * 98;
      const box = this.add.rectangle(x, 150, 92, 36, COLORS.white).setRounded(18).setStrokeStyle(3, 0xe5d3b3);
      const label = this.add.text(x, 150, t(`kitchen.stations.${id}`), textStyle(16, COLORS.gray)).setOrigin(0.5);
      return { id, box, label };
    });
  }

  updateStepper() {
    const at = STATIONS.indexOf(this.station);
    this.steps.forEach(({ box, label }, i) => {
      box.setFillStyle(i < at ? 0xdff3e0 : COLORS.white).setStrokeStyle(i === at ? 4 : 3, i === at ? COLORS.orange : 0xe5d3b3);
      label.setColor(i === at ? '#2d3142' : i < at ? '#2e7d32' : '#9e9e9e');
    });
  }

  buildCard() {
    const { x, y, width, height } = CARD;
    this.add.rectangle(x, y, width, height, 0xfffdf6).setOrigin(0, 0).setRounded(18).setStrokeStyle(4, 0xe5d3b3);
    art(this, x + 34, y + 32, { key: `skills/${this.skill.id}`, emoji: this.recipe.emoji, size: 38 });
    this.add.text(x + 62, y + 32, t('kitchen.recipe'), textStyle(26, COLORS.ink)).setOrigin(0, 0.5);
    const rows = this.recipe.ingredients;
    const rowHeight = Math.min(58, (height - 110) / rows.length);
    rows.forEach((ingredient, i) => {
      const rowY = y + 82 + i * rowHeight;
      const back = this.add.rectangle(x + 8, rowY, width - 16, rowHeight - 4, 0xfff4dd, 0).setOrigin(0, 0.5).setRounded(10);
      const picture = food(this, x + 34, rowY, ingredient, Math.min(34, rowHeight - 14));
      const text = this.add.text(x + 60, rowY, this.cardText(ingredient), textStyle(18, COLORS.ink, { align: 'left', wordWrap: { width: width - 100 } })).setOrigin(0, 0.5);
      const tick = this.add.text(x + width - 24, rowY, '✓', textStyle(24, COLORS.greenDark)).setOrigin(0.5).setVisible(false);
      this.cardRows[ingredient.key] = { back, picture, text, tick, gathered: false, measured: false };
    });
    const cook = this.recipe.cook;
    const cookLine = [cook.celsius ? t('kitchen.celsius', { degrees: cook.celsius }) : null, cook.minutes ? t('kitchen.minutes', { minutes: cook.minutes }) : null].filter(Boolean).join('  ·  ');
    if (cookLine) this.add.text(x + width / 2, y + height - 46, cookLine, textStyle(18, COLORS.gray)).setOrigin(0.5);
    this.add.text(x + width / 2, y + height - 20, t('kitchen.sourceNote', { site: this.recipe.source.site }), textStyle(14, COLORS.gray)).setOrigin(0.5);
  }

  // Marks a card row: 'current' (highlighted), 'gathered' or 'measured' (ticked).
  markRow(key, mark) {
    const row = this.cardRows[key];
    if (!row) return;
    if (mark === 'current') {
      Object.values(this.cardRows).forEach((other) => other.back.setFillStyle(0xfff4dd, 0));
      row.back.setFillStyle(0xffe2b0, 1);
      return;
    }
    row[mark] = true;
    row.back.setFillStyle(0xfff4dd, 0);
    row.tick.setVisible(true);
    popIn(this, row.tick);
  }

  clearTicks() {
    Object.values(this.cardRows).forEach((row) => row.tick.setVisible(false));
  }

  // A recipe card line: the recipe's own amount, and "× 2" at a party.
  cardText(ingredient) {
    const line = this.words.cardLine(ingredient.base || ingredient, this.ingredientWords(ingredient));
    // Non-breaking, so "× 2" never wraps apart.
    return this.recipe.factor > 1 ? `${line}\u00a0\u00a0×\u00a0${this.recipe.factor}` : line;
  }

  ingredientWords(ingredient) {
    return this.words.INGREDIENTS[ingredient.key];
  }

  // ---- talking ----
  // Sentences said together; the bubble shows them too.
  say(lines, { show } = {}) {
    const line = lines.filter(Boolean).join(' ');
    this.narrator.say(line, { show: show || line, force: true });
  }

  // Everything drawn for one station, removed when the next starts.
  keep(...objects) {
    this.stageObjects.push(...objects);
    return objects[0];
  }

  clearStage() {
    this.stageObjects.forEach((object) => object && object.destroy());
    this.stageObjects = [];
    if (this.surface) this.surface.destroy();
    this.surface = null;
    if (this.tray) this.tray.destroy();
    this.tray = null;
  }

  setStation(station) {
    this.station = station;
    this.updateStepper();
    this.hint.resume();
    this.report(this.snapshot());
  }

  snapshot() {
    return {
      recipe: this.recipe.id,
      factor: this.recipe.factor,
      level: this.level.id,
      station: this.station,
      points: this.points,
      counter: { ...this.counter },
      shopping: shoppingList(this.recipe),
      measuring: this.measure ? { key: this.measure.ingredient.key, status: measureStatus(this.measure), amount: measured(this.measure), target: target(this.measure.ingredient), tools: this.toolChoices(this.measure.ingredient), valid: toolsFor(this.measure.ingredient, this.level), best: bestTool(this.measure.ingredient, this.level) } : null,
      prep: this.recipe.prep[this.prepIndex] ? { index: this.prepIndex, action: this.recipe.prep[this.prepIndex].action, kind: prepKind(this.recipe.prep[this.prepIndex]), progress: this.progress } : null,
      cook: { appliance: this.recipe.cook.appliance, minutes: this.recipe.cook.minutes || 0, set: this.timerMinutes, cooking: Boolean(this.cooking), ding: this.ding },
      cleanup: { job: this.cleanupJob, left: this.cleanLeft, done: this.cleaned, items: this.cleanItems() },
      serve: { kind: this.recipe.serve.kind, placed: this.placed.length, count: { stack: (this.recipe.serve.layers || []).length, dress: null }[this.recipe.serve.kind] ?? this.recipe.serve.count, dressed: this.dressed.map(({ id, place, spot }) => ({ id, place, spot })) },
      mistakes: { ...this.mistakes },
    };
  }

  // What is left to clean: things to put away (and where they go), dishes,
  // or crumbs on the counter (where they are).
  cleanItems() {
    if (this.station !== 'clean') return [];
    if (this.cleanupJob === 'putAway') return (this.leftovers || []).map(({ ingredient }) => ({ key: ingredient.key, kept: ingredient.kept }));
    if (this.cleanupJob === 'dishes') return (this.dishes || []).filter((entry) => !entry.washed).map((entry) => ({ key: entry.dish }));
    return (this.crumbs || []).map((crumb) => ({ x: crumb.x, y: crumb.y }));
  }

  // Where the idle arrow points: the next thing to tap.
  hintPoint() {
    const at = (object) => (object && object.active ? object.getBounds() : null);
    const centre = (bounds) => bounds && { x: bounds.centerX, y: bounds.centerY };
    switch (this.station) {
      case 'wash':
      case 'prep':
        return centre(at(this.focus));
      case 'gather': {
        const next = shoppingList(this.recipe).find(({ key, count }) => (this.counter[key] || 0) < count);
        if (!next) return null;
        const item = this.pantryItems && this.pantryItems[next.key];
        const place = this.places[keptIn(getIngredient(this.recipe, next.key))];
        return centre(at(place.isOpen ? item.picture : place.doors[0]));
      }
      case 'measure': {
        if (!this.measure) return null;
        const status = measureStatus(this.measure);
        if (status === 'right' && this.doneButton) return centre(at(this.doneButton.box));
        if (status === 'over' && this.undoButton) return centre(at(this.undoButton.box));
        const tool = this.toolButtons && this.toolButtons[bestTool(this.measure.ingredient, this.level)];
        return centre(at(tool && tool.box));
      }
      case 'cook':
        return centre(at(this.cookFocus));
      case 'clean':
        return centre(at(this.cleanFocus));
      case 'serve':
        return centre(at(this.serveFocus));
      default:
        return null;
    }
  }

  // ---- 1. wash hands ----
  // A big sink filling the stage, water running from the tap onto the hands.
  startWash() {
    this.clearStage();
    this.setStation('wash');
    const sink = drawSink(this, STAGE_X, SINK_WASH.y, '');
    sink.box.setScale(SINK_WASH.scale);
    this.keep(sink.box);
    const water = this.keep(this.add.rectangle(SINK_WASH.waterX, SINK_WASH.waterTop, 22, SINK_WASH.handsY - SINK_WASH.waterTop, 0x8fd3f4, 0.75).setOrigin(0.5, 0).setRounded(10));
    this.tweens.add({ targets: water, alpha: 0.45, scaleX: 0.8, duration: 260, yoyo: true, repeat: -1 });
    this.focus = this.keep(glyph(this, SINK_WASH.waterX - 30, SINK_WASH.handsY + 20, '👐', 160));
    this.tag('hands', this.focus);
    this.bubbles = [];
    this.rubbed = 0;
    this.say([this.words.say.kitchen.wash()]);
    play(this, 'kitchen-tap', { volume: 0.5 });
    const area = { left: STAGE_X - 240, top: 280, width: 480, height: 300 };
    this.rubArea(area.left, area.top, area.width, area.height, () => this.washed(), (x, y) => {
      this.focus.setAngle(Math.sin(this.rubbed / 50) * 8);
      if (Math.random() > 0.25) return;
      const bubble = this.keep(glyph(this, x + Phaser.Math.Between(-30, 30), y + Phaser.Math.Between(-30, 30), '🫧', 44));
      popIn(this, bubble);
    }, undefined, SINK_WASH.meterY);
  }

  washed() {
    play(this, 'correct');
    this.say([this.words.say.kitchen.washed()]);
    this.time.delayedCall(900, () => this.startGather());
  }

  // A rub over an area: calls `onDone` after RUB_GOAL pixels of rubbing.
  // `own` keeps its meter with the things of the current step.
  rubArea(left, top, width, height, onDone, onRub = () => {}, own = (object) => this.keep(object), meterY = top - 16) {
    let last = null;
    this.rubbed = 0;
    own(this.add.rectangle(STAGE_X, meterY, 300, 18, COLORS.white).setRounded(9).setDepth(4).setStrokeStyle(2, 0xe5d3b3));
    this.meter = own(this.add.rectangle(STAGE_X - 150, meterY, 0, 18, COLORS.green).setOrigin(0, 0.5).setRounded(9).setDepth(5));
    const move = (x, y) => {
      if (last) {
        this.rubbed += Math.hypot(x - last.x, y - last.y);
        onRub(left + x, top + y);
      }
      last = { x, y };
      this.meter.setSize(Math.min(300, (300 * this.rubbed) / RUB_GOAL), 18);
      this.hint.reset();
      if (this.rubbed >= RUB_GOAL && this.surface) {
        this.surface.setEnabled(false);
        onDone();
      }
    };
    this.surface = new DragSurface(this, left, top, width, height, {
      onStart: (x, y) => {
        last = { x, y };
      },
      onMove: move,
      onEnd: () => {
        last = null;
        this.report({ rubbed: Math.round(this.rubbed) });
      },
    });
  }

  // ---- 2. gather from the fridge and the cupboard ----
  startGather() {
    this.clearStage();
    this.setStation('gather');
    this.counter = {};
    this.counterSlots = {};
    this.drawKitchen();
    // What to bring, drawn faded on the counter.
    this.recipe.ingredients.forEach((ingredient) => this.counterSlot(ingredient));
    this.pantryItems = {};
    const stock = pantryStock(this.recipe, RECIPES.filter((other) => other !== this.recipe));
    ['fridge', 'cupboard'].forEach((placeId) => {
      const place = this.places[placeId];
      const perShelf = placeId === 'fridge' ? 3 : 5;
      const room = perShelf * (placeId === 'fridge' ? 3 : 2);
      // The recipe's own things first; other recipes' things while there is room.
      const here = stock.filter((item) => item.kept === placeId);
      const items = [...here.filter((item) => !item.extra), ...here.filter((item) => item.extra)].slice(0, room);
      items.forEach((item, i) => {
        const shelf = Math.floor(i / perShelf);
        const slot = i % perShelf;
        const x = -place.width / 2 + (place.width / perShelf) * (slot + 0.5);
        const y = place.shelfY(shelf) - ITEM / 2 - 4;
        const picture = food(this, x, y, item, ITEM);
        const badge = this.add.text(x + 20, y + 20, '', textStyle(16, COLORS.white, { backgroundColor: '#4a6fe3', padding: { x: 5, y: 1 } })).setOrigin(0.5);
        place.items.add([picture, badge]);
        const entry = { item, picture, badge, stock: item.stock };
        this.pantryItems[item.key] = entry;
        this.showStock(entry);
        picture.setInteractive({ useHandCursor: true }).on('pointerup', () => place.isOpen && this.take(entry, picture));
        this.tag(`item:${item.key}`, picture);
      });
    });
    this.say([this.words.say.kitchen.gather()]);
  }

  // The fridge, the cupboard and the counter (gathering and putting away).
  drawKitchen({ withCupboard = true } = {}) {
    this.keep(drawCounter(this, 600, COUNTER_TOP, 660));
    const fridge = drawFridge(this, FRIDGE_AT.x, FRIDGE_AT.y, t('kitchen.fridge'));
    this.keep(fridge.box);
    this.places = { fridge };
    if (withCupboard) {
      const cupboard = drawCupboard(this, CUPBOARD_AT.x, CUPBOARD_AT.y, t('kitchen.cupboard'));
      this.keep(cupboard.box);
      this.places.cupboard = cupboard;
    }
    Object.entries(this.places).forEach(([id, place]) => {
      place.doors.forEach((door) => door.setInteractive({ useHandCursor: true }).on('pointerup', () => this.tapPlace(id)));
      this.tag(id, place.doors[0]);
    });
  }

  tapPlace(id) {
    const place = this.places[id];
    if (this.station === 'gather' && !place.isOpen) {
      place.open();
      play(this, id === 'fridge' ? 'kitchen-fridge' : 'kitchen-cupboard', { volume: id === 'fridge' ? 0.35 : 0.6 });
      return;
    }
    if (this.station === 'clean' && this.cleanupJob === 'putAway') this.putAway(id);
  }

  showStock(entry) {
    entry.badge.setText(entry.stock > 1 ? `×${entry.stock}` : '').setVisible(entry.stock > 1);
    entry.picture.setAlpha(entry.stock > 0 ? 1 : 0.25);
  }

  take(entry, picture) {
    if (entry.stock <= 0) return;
    const check = gatherCheck(this.recipe, this.counter, entry.item.key);
    if (check !== 'take') {
      this.mistakes.gather += 1;
      play(this, 'wrong');
      oops(this, picture.getBounds().centerX, picture.getBounds().centerY, { shake: false });
      this.say([check === 'notInRecipe' ? this.words.say.kitchen.notInRecipe() : this.words.say.kitchen.enough()]);
      this.report(this.snapshot());
      return;
    }
    entry.stock -= 1;
    this.showStock(entry);
    this.counter[entry.item.key] = (this.counter[entry.item.key] || 0) + 1;
    play(this, 'star', { detune: 100 * Object.keys(this.counter).length });
    const slot = this.counterSlot(entry.item);
    const bounds = picture.getBounds();
    const flying = food(this, bounds.centerX, bounds.centerY, entry.item, ITEM).setDepth(30);
    this.tweens.add({
      targets: flying,
      x: slot.x,
      y: slot.y,
      duration: 380,
      ease: 'Quad.easeOut',
      onComplete: () => {
        flying.destroy();
        slot.update();
      },
    });
    const wanted = shoppingList(this.recipe).find(({ key }) => key === entry.item.key);
    if (this.counter[entry.item.key] === wanted.count) this.markRow(entry.item.key, 'gathered');
    this.report(this.snapshot());
    if (gatherDone(this.recipe, this.counter)) {
      if (!this.mistakes.gather) this.addPoint();
      this.say([this.words.say.kitchen.gathered()]);
      this.time.delayedCall(1100, () => this.startMeasure());
    }
  }

  // A place on the counter per ingredient, in the recipe's order. Before
  // anything is taken it shows a faded picture of what goes there and a dot
  // per thing to take, so a child who can't read the card sees what to look
  // for and how many; each thing taken fills its dot.
  counterSlot(ingredient) {
    if (this.counterSlots[ingredient.key]) return this.counterSlots[ingredient.key];
    const i = this.recipe.ingredients.findIndex((own) => own.key === ingredient.key);
    const x = 660 + (i % 7) * 86;
    const y = COUNTER_TOP + 46 + Math.floor(i / 7) * 76;
    const wanted = (shoppingList(this.recipe).find(({ key }) => key === ingredient.key) || { count: 1 }).count;
    const slot = { x, y, picture: null, ingredient };
    this.keep(this.add.rectangle(x, y + 4, 78, 70, COLORS.white, 0.45).setRounded(14).setStrokeStyle(2, 0xd9c3a0));
    slot.ghost = this.keep(food(this, x, y - 4, ingredient, ITEM - 8).setAlpha(0.3));
    const perRow = 4;
    slot.pips = Array.from({ length: wanted }, (_, n) => {
      const inRow = Math.min(perRow, wanted - Math.floor(n / perRow) * perRow);
      const px = x + ((n % perRow) - (inRow - 1) / 2) * 15;
      return this.keep(this.add.circle(px, y + 30 + Math.floor(n / perRow) * 13, 5, COLORS.white).setStrokeStyle(2, 0x9e9e9e));
    });
    slot.update = () => {
      if (!slot.picture) {
        slot.ghost.setVisible(false);
        slot.picture = this.keep(food(this, x, y - 4, ingredient, ITEM - 4));
        popIn(this, slot.picture);
      }
      const count = this.counter[ingredient.key] || 0;
      slot.pips.forEach((pip, n) => pip.setFillStyle(n < count ? COLORS.green : COLORS.white).setStrokeStyle(2, n < count ? 0x2e7d32 : 0x9e9e9e));
    };
    this.counterSlots[ingredient.key] = slot;
    return slot;
  }

  // ---- 3. measure ----
  startMeasure() {
    this.clearStage();
    this.setStation('measure');
    this.keep(drawCounter(this, 340, COUNTER_TOP, 920));
    this.toMeasure = this.recipe.ingredients.filter(isMeasured);
    this.measures = [];
    // The card's ticks now count what is measured (counted things are done).
    this.clearTicks();
    this.recipe.ingredients.filter((ingredient) => !isMeasured(ingredient)).forEach((ingredient) => this.cardRows[ingredient.key].tick.setVisible(true));
    this.measureBowl = this.keep(art(this, 1000, 430, { key: 'kitchen/bowl', emoji: '🥣', size: 150 }));
    this.say([this.words.say.kitchen.measure()]);
    this.time.delayedCall(700, () => this.nextMeasure());
  }

  // The tools offered for an ingredient: younger children get the right one;
  // older children every tool of their level (wrong ones included).
  toolChoices(ingredient) {
    if (!this.level.pickTool) return [bestTool(ingredient, this.level)];
    return this.level.tools;
  }

  nextMeasure() {
    (this.measureObjects || []).forEach((object) => object.destroy());
    this.measureObjects = [];
    const ingredient = this.toMeasure[this.measures.length];
    if (!ingredient) {
      this.measure = null;
      if (!this.mistakes.measure) this.addPoint();
      this.time.delayedCall(700, () => this.startPrep());
      return;
    }
    this.measure = startMeasure(ingredient);
    this.markRow(ingredient.key, 'current');
    const own = (object) => {
      this.measureObjects.push(object);
      return object;
    };
    own(food(this, 560, 400, ingredient, 120));
    own(this.add.text(560, 490, this.cardText(ingredient), textStyle(28, COLORS.ink, { stroke: '#ffffff', strokeThickness: 6 })).setOrigin(0.5));
    // The gauge: how much is in so far, and (younger children) where to stop.
    // The jug and the scale have their own numbers to read; cups and spoons
    // fill a bar over the bowl.
    const goal = target(ingredient);
    const family = familyOf(ingredient);
    this.instrument = null;
    if (family === 'jug' || family === 'scale') {
      this.measureBowl.setVisible(false);
      const options = { axis: gaugeAxis(goal), goal, mark: this.level.mark, own, unit: this.words.TOOLS[family].label.replace(/^\S+\s/, ''), picture: (scene, x, y, size) => food(scene, x, y, ingredient, size) };
      this.instrument = family === 'jug' ? new Jug(this, 950, 350, options) : new Scale(this, 950, 370, options);
      this.gaugeText = own(this.add.text(950, 520, '', textStyle(22, COLORS.ink, { stroke: '#ffffff', strokeThickness: 5 })).setOrigin(0.5));
      this.gaugeFill = null;
    } else {
      this.measureBowl.setVisible(true);
    }
    const full = goal * 1.5;
    const gauge = { x: 790, y: 270, width: 400 };
    this.gauge = { ...gauge, full };
    if (!this.instrument) {
      own(this.add.rectangle(gauge.x, gauge.y, gauge.width, 30, COLORS.white).setRounded(15).setStrokeStyle(3, 0xe5d3b3));
      this.gaugeFill = own(this.add.rectangle(gauge.x - gauge.width / 2, gauge.y, 0, 30, 0x7cc4f0).setOrigin(0, 0.5).setRounded(15));
      if (this.level.mark) own(this.add.rectangle(gauge.x - gauge.width / 2 + (gauge.width * goal) / full, gauge.y, 6, 46, COLORS.red));
      this.gaugeText = own(this.add.text(gauge.x, gauge.y + 38, '', textStyle(22, COLORS.ink)).setOrigin(0.5));
    }
    // The tools.
    this.toolButtons = {};
    const tools = this.toolChoices(ingredient);
    const width = Math.min(116, 880 / tools.length - 10);
    tools.forEach((toolId, i) => {
      const x = 800 + (i - (tools.length - 1) / 2) * (width + 10);
      // The tool's picture above its name ("½ cup", "tsp").
      const name = this.words.TOOLS[toolId].label.replace(/^\S+\s/, '');
      const button = new Button(this, x, 640, { label: name, width, height: 92, fontSize: 19, color: COLORS.white, textColor: COLORS.ink, onTap: () => this.scoop(toolId) });
      button.label.setY(24);
      const look = TOOL_PICTURES[TOOLS[toolId].family];
      button.add(art(this, 0, -14, { key: look.key, emoji: look.emoji, size: look.size * (TOOL_SIZES[toolId] || 1) }));
      own(button);
      this.toolButtons[toolId] = button;
      this.tag(`tool:${toolId}`, button.box);
    });
    if (this.level.check) {
      this.undoButton = own(new Button(this, 1150, 420, { label: '↩', width: 90, height: 70, fontSize: 34, color: COLORS.white, textColor: COLORS.ink, onTap: () => this.unscoop() }));
      this.doneButton = own(new Button(this, 1150, 510, { label: t('kitchen.done'), width: 170, height: 70, fontSize: 24, color: COLORS.green, onTap: () => this.checkMeasure() }));
      this.tag('measure-undo', this.undoButton.box);
      this.tag('measure-done', this.doneButton.box);
    } else {
      this.undoButton = null;
      this.doneButton = null;
    }
    this.updateGauge();
    const words = this.ingredientWords(ingredient);
    const doubled = this.recipe.factor > 1;
    this.say([this.words.name(words), this.words.amount(ingredient.base || ingredient, words), doubled ? this.words.say.kitchen.double() : null, this.level.pickTool ? this.words.say.kitchen.pickTool() : null]);
    this.report(this.snapshot());
  }

  updateGauge() {
    const { ingredient } = this.measure;
    const amount = measured(this.measure);
    const soFar = amount ? t('kitchen.soFar', { amount: this.amountText(ingredient, amount) }) : '';
    if (this.instrument) {
      this.instrument.set(amount, this.measure.scoops.length);
      // Older children read the jug or the scale themselves.
      this.gaugeText.setText(this.level.mark ? soFar : '');
      return;
    }
    this.gaugeFill.setSize(Math.min(this.gauge.width, (this.gauge.width * amount) / this.gauge.full), 30);
    this.gaugeText.setText(soFar);
  }

  // An amount so far, in the recipe's own unit when it comes out even.
  amountText(ingredient, amount) {
    if (ingredient.unit === 'g') return this.words.shortAmount({ qty: amount, unit: 'g' });
    if (ingredient.unit === 'ml') return this.words.shortAmount({ qty: amount, unit: 'ml' });
    const per = { cup: 240, tbsp: 15, tsp: 5 }[ingredient.unit];
    const qty = amount / per;
    return Number.isInteger(qty * 4) ? this.words.shortAmount({ qty, unit: ingredient.unit }) : this.words.shortAmount({ qty: amount, unit: 'ml' });
  }

  scoop(toolId) {
    if (!this.measure || (measureStatus(this.measure) === 'right' && !this.level.check)) return;
    const result = addScoop(this.measure, toolId);
    const button = this.toolButtons[toolId];
    if (result === 'wrongTool') {
      this.mistakes.measure += 1;
      play(this, 'wrong');
      button.shake();
      this.say([this.words.say.kitchen.wrongTool({ tool: this.words.TOOLS[toolId].a })]);
      this.report(this.snapshot());
      return;
    }
    button.pop();
    if (toolId === 'jug') play(this, 'kitchen-pour', { volume: 0.5 });
    else play(this, 'star', { volume: 0.4, detune: 60 * this.measure.scoops.length });
    // A scoop flies into the bowl.
    const drop = this.add.circle(button.x, button.y - 50, 14, 0xf3e0c0).setDepth(20);
    this.tweens.add({ targets: drop, x: 1000, y: 420, scale: 0.4, duration: 300, onComplete: () => drop.destroy() });
    this.updateGauge();
    if (result === 'tooMuch') this.say([this.words.say.kitchen.tooMuch()]);
    if (result === 'enough' && !this.level.check) this.measuredOne();
    this.report(this.snapshot());
  }

  unscoop() {
    if (!this.measure || !this.measure.scoops.length) return;
    undoScoop(this.measure);
    this.updateGauge();
    this.report(this.snapshot());
  }

  checkMeasure() {
    if (!this.measure) return;
    const status = measureStatus(this.measure);
    if (status === 'right') {
      this.measuredOne();
      return;
    }
    this.mistakes.measure += 1;
    play(this, 'wrong');
    this.say([status === 'over' ? this.words.say.kitchen.tooMuch() : this.words.say.kitchen.notEnough()]);
    this.report(this.snapshot());
  }

  measuredOne() {
    const done = this.measure;
    this.measures.push(done);
    this.measure = null;
    play(this, 'correct');
    this.markRow(done.ingredient.key, 'measured');
    this.say([this.words.say.kitchen.measured()]);
    this.report(this.snapshot());
    this.time.delayedCall(800, () => this.nextMeasure());
  }

  // ---- 4. prepare ----
  startPrep() {
    this.clearStage();
    (this.measureObjects || []).forEach((object) => object.destroy());
    this.measureObjects = [];
    this.setStation('prep');
    this.keep(drawCounter(this, 340, COUNTER_TOP, 920));
    this.prepIndex = 0;
    this.nextPrep();
  }

  nextPrep() {
    (this.prepObjects || []).forEach((object) => object && object.destroy());
    this.prepObjects = [];
    if (this.surface) this.surface.destroy();
    this.surface = null;
    const action = this.recipe.prep[this.prepIndex];
    if (!action) {
      this.startCook();
      return;
    }
    this.progress = 0;
    const own = (object) => {
      this.prepObjects.push(object);
      return object;
    };
    const ingredient = getIngredient(this.recipe, action.on);
    const emoji = ingredient ? ingredient.emoji : { bowl: '🥣', tin: '🧁', burger: '🥣', sausage: '🥣' }[action.on] || '🥣';
    // A bowl (kitchen/bowl) or the muffin tin's emoji when it isn't an ingredient.
    const vessel = emoji === '🥣' ? 'kitchen/bowl' : null;
    // A bowl to stir is drawn big, so what is in it shows.
    const stirred = Boolean(vessel) && prepKind(action) === 'rub';
    this.focus = own(ingredient ? food(this, STAGE_X, 400, ingredient, 170) : art(this, STAGE_X, stirred ? 420 : 400, { key: vessel, emoji, size: stirred ? 270 : 170 }));
    this.tag('prep-target', this.focus);
    if (ingredient) this.markRow(ingredient.key, 'current');
    const lines = [this.words.say.kitchen.prep[action.action](action)];
    if (GROWN_UP.has(action.action)) {
      own(glyph(this, STAGE_X - 230, 400, '🧑‍🍳', 90));
      own(this.add.text(STAGE_X - 230, 470, t('kitchen.grownUp'), textStyle(18, COLORS.gray)).setOrigin(0.5));
      lines.unshift(this.words.say.kitchen.grownUp());
    }
    if (prepKind(action) === 'tap') {
      // A row of what each tap makes (cracked eggs, filled cups, halves...).
      this.results = [];
      // Shaping makes what then cooks (patties, sausages): no buns yet.
      const made = { crack: '🍳', fill: '🧁' }[action.action] || emoji;
      // Cracked eggs and chopped pieces have pictures of their own.
      const madePicture = { crack: 'kitchen/food/eggCracked', cut: ingredient && `kitchen/food/${ingredient.key}Chopped` }[action.action];
      const perRow = Math.min(action.times, 6);
      for (let i = 0; i < action.times; i++) {
        const x = STAGE_X + ((i % perRow) - (perRow - 1) / 2) * 70;
        const y = 600 + Math.floor(i / perRow) * 64;
        const piece =
          action.action === 'shape'
            ? this.cookedArt(x, y, 50)
            : action.action === 'peel' && ingredient
              ? this.peeledArt(x, y, ingredient, 56)
              : madePicture
                ? art(this, x, y, { key: madePicture, emoji: made, size: 50 })
                : made === emoji && ingredient
                  ? food(this, x, y, ingredient, 50)
                  : glyph(this, x, y, made, 50);
        this.results.push(own(piece.setAlpha(0.18)));
      }
      this.focus.setInteractive({ useHandCursor: true }).on('pointerup', () => this.prepTap(action));
    } else {
      const area = { left: STAGE_X - 200, top: 280, width: 400, height: 250 };
      const progress = () => Math.min(1, this.rubbed / RUB_GOAL);
      // Grating rubs the ingredient on a grater; a bowl shows its mix being
      // stirred; anything else wobbles.
      let onRub = () => this.focus.setAngle(Math.sin(this.rubbed / 60) * 12);
      if (action.action === 'grate' && ingredient) {
        const grater = grating(this, this.focus, ingredient, own);
        onRub = (x, y) => grater.rub(x, y, progress());
      } else if (stirred) {
        const bowl = mixing(this, this.focus, inBowl(this.recipe, this.prepIndex), own, { tool: action.action === 'whisk' ? 'whisk' : 'spoon', area });
        onRub = (x, y) => bowl.stir(x, y, progress());
      }
      this.rubArea(area.left, area.top, area.width, area.height, () => this.prepDone(), onRub, own);
    }
    this.say(lines);
    this.report(this.snapshot());
  }

  prepTap(action) {
    if (this.progress >= action.times) return;
    const result = this.results[this.progress];
    this.progress += 1;
    if (['cut', 'crack', 'shape'].includes(action.action)) play(this, 'kitchen-chop', { volume: 0.7, detune: 40 * this.progress });
    else play(this, 'star', { volume: 0.4, detune: 80 * this.progress });
    const more = this.progress < action.times;
    const ingredient = getIngredient(this.recipe, action.on);
    // Their pieces go with the step's other things when it ends.
    const own = (object) => {
      this.prepObjects.push(object);
      return object;
    };
    if (action.action === 'peel') this.peel(result);
    else if (action.action === 'crack') crackEgg(this, this.focus, result, own, { more });
    else if (action.action === 'cut' && ingredient) cut(this, this.focus, result, ingredient, own, { more });
    else {
      result.setAlpha(1);
      popIn(this, result);
    }
    // A squeeze for each tap (a cracked or cut one comes apart instead).
    if (!['crack', 'cut'].includes(action.action)) this.tweens.add({ targets: this.focus, scale: this.focus.scale * 0.9, yoyo: true, duration: 90 });
    this.hint.reset();
    this.report(this.snapshot());
    if (this.progress >= action.times) this.prepDone();
  }

  // A peeled ingredient (kitchen/food/<key>Peeled), or its emoji.
  peeledArt(x, y, ingredient, size) {
    return art(this, x, y, { key: `kitchen/food/${ingredient.key}Peeled`, emoji: ingredient.emoji, size });
  }

  // One tap peels one: the peel falls away in strips, the peeled fruit shows
  // where the whole one was, then moves down to its place in the row (and a
  // whole one comes back while there are more to peel).
  peel(result) {
    const action = this.recipe.prep[this.prepIndex];
    const ingredient = getIngredient(this.recipe, action.on);
    const { x, y } = this.focus;
    [-1, 0, 1].forEach((side) => {
      const strip = this.add.ellipse(x + side * 30, y + 10, 30, 110, 0xf2cf3a).setStrokeStyle(3, 0xc9a227).setAngle(side * 25).setDepth(12);
      this.tweens.add({ targets: strip, x: x + side * 120 + 10, y: y + 150, angle: side * 80 + 30, alpha: 0, duration: 650, ease: 'Quad.easeIn', onComplete: () => strip.destroy() });
    });
    const peeled = this.peeledArt(x, y, ingredient, 170).setDepth(11);
    this.prepObjects.push(peeled);
    this.focus.setAlpha(0.02);
    popIn(this, peeled);
    this.time.delayedCall(450, () => {
      if (!peeled.active) return;
      this.tweens.add({
        targets: peeled,
        x: result.x,
        y: result.y,
        scale: result.scale,
        duration: 320,
        ease: 'Quad.easeIn',
        onComplete: () => {
          peeled.destroy();
          if (!result.active) return;
          result.setAlpha(1);
          popIn(this, result);
        },
      });
      if (this.focus && this.focus.active && this.progress < action.times) {
        this.focus.setAlpha(1);
        popIn(this, this.focus);
      }
    });
  }

  prepDone() {
    play(this, 'correct');
    // A peeled, cracked or cut one is still on its way down to the row.
    const settle = { peel: 1100, crack: 1300, cut: CUT_MS }[this.recipe.prep[this.prepIndex].action] || 700;
    this.prepIndex += 1;
    this.report(this.snapshot());
    this.time.delayedCall(settle, () => this.nextPrep());
  }

  // ---- 5. cook ----
  startCook() {
    this.clearStage();
    (this.prepObjects || []).forEach((object) => object && object.destroy());
    this.prepObjects = [];
    Object.values(this.cardRows).forEach((row) => row.back.setFillStyle(0xfff4dd, 0));
    this.setStation('cook');
    const { appliance, minutes } = this.recipe.cook;
    if (appliance === 'blender') {
      // The fruit goes in whole and comes out smooth (ui/Blender.js).
      const pieces = (this.recipe.cook.pieces || []).flatMap(({ count = 1, ...piece }) => Array.from({ length: count }, () => piece));
      this.blender = this.keep(new Blender(this, STAGE_X - 40, 390, { pieces, color: this.recipe.cook.color }));
      this.say([this.words.say.kitchen.cook({ appliance })]);
      this.holdButton(() => this.blended());
      return;
    }
    this.applianceArt = drawAppliance(this, STAGE_X, 400, appliance);
    this.keep(this.applianceArt.box);
    this.dish = (appliance === 'blender' ? art(this, 0, -40, { key: 'kitchen/serve/strawberry', emoji: '🍓', size: 80 }) : this.cookedArt(0, 10, 80)).setAlpha(0.9);
    this.applianceArt.box.add(this.dish);
    if (!TIMED.has(appliance)) {
      this.say([this.words.say.kitchen.cook({ appliance })]);
      this.holdButton(() => this.blended());
      return;
    }
    this.keep(glyph(this, STAGE_X - 260, 330, '🧑‍🍳', 90));
    this.keep(this.add.text(STAGE_X - 260, 400, t('kitchen.grownUp'), textStyle(18, COLORS.gray)).setOrigin(0.5));
    this.timerMinutes = 0;
    const dialX = STAGE_X + 300;
    this.keep(this.add.circle(dialX, 380, 80, COLORS.white).setStrokeStyle(8, COLORS.orange));
    this.dialText = this.keep(this.add.text(dialX, 380, '', textStyle(34, COLORS.ink)).setOrigin(0.5));
    const step = timerStep(minutes);
    const minus = this.keep(new Button(this, dialX - 70, 500, { label: `−${step}`, width: 100, height: 70, fontSize: 26, color: COLORS.white, textColor: COLORS.ink, onTap: () => this.turnDial(-step) }));
    const plus = this.keep(new Button(this, dialX + 70, 500, { label: `+${step}`, width: 100, height: 70, fontSize: 26, color: COLORS.white, textColor: COLORS.ink, onTap: () => this.turnDial(step) }));
    const start = this.keep(new Button(this, dialX, 590, { label: t('kitchen.start'), width: 200, height: 70, fontSize: 26, color: COLORS.green, onTap: () => this.startTimer() }));
    this.tag('timer-minus', minus.box);
    this.tag('timer-plus', plus.box);
    this.tag('timer-start', start.box);
    this.cookFocus = plus.box;
    this.startTimerButton = start;
    this.turnDial(0);
    this.say([this.words.say.kitchen.cook({ appliance }), this.words.say.kitchen.setTimer({ minutes })]);
  }

  // What cooks: the recipe's `cook.picture` (a sausage), else its `cook.dish`
  // emoji (a patty), else the finished dish.
  cookedArt(x, y, size) {
    const { picture = null, dish } = this.recipe.cook;
    return art(this, x, y, { key: picture, emoji: dish || this.recipe.emoji, size: picture ? size * 1.4 : size });
  }

  turnDial(change) {
    this.timerMinutes = Phaser.Math.Clamp(this.timerMinutes + change, 0, 60);
    this.dialText.setText(t('kitchen.minutes', { minutes: this.timerMinutes }));
    if (change) play(this, 'star', { volume: 0.3, detune: this.timerMinutes * 20 });
    this.cookFocus = this.timerMinutes === this.recipe.cook.minutes ? this.startTimerButton && this.startTimerButton.box : this.cookFocus;
    this.report(this.snapshot());
  }

  startTimer() {
    const { minutes } = this.recipe.cook;
    if (this.timerMinutes !== minutes) {
      play(this, 'wrong');
      this.say([this.words.say.kitchen.timerWrong({ minutes })]);
      return;
    }
    play(this, 'correct');
    const sound = { stove: 'kitchen-sizzle', pot: 'kitchen-boil' }[this.recipe.cook.appliance];
    if (sound) this.time.delayedCall(300, () => play(this, sound, { volume: 0.5 }));
    this.dish.setAlpha(1);
    this.cooking = { left: minutes, total: minutes };
    this.cookTimer = this.time.addEvent({
      delay: COOK_MS / minutes,
      repeat: minutes - 1,
      callback: () => {
        this.cooking.left -= 1;
        if (this.cornerDial) this.cornerDial.setText(t('kitchen.minutes', { minutes: this.cooking.left }));
        if (this.cooking.left <= 0) this.timerDone();
      },
    });
    this.time.delayedCall(500, () => this.startCleanup());
  }

  timerDone() {
    this.ding = true;
    play(this, 'ding');
    this.report(this.snapshot());
    if (this.cleaned) this.ready();
  }

  // The blender: hold the button until it is smooth.
  holdButton(onDone) {
    const button = this.keep(new Button(this, STAGE_X + 280, 520, { label: t('kitchen.hold'), width: 180, height: 90, fontSize: 30, color: COLORS.orange, onTap: () => {} }));
    this.tag('blender-hold', button.box);
    this.cookFocus = button.box;
    const back = this.keep(this.add.rectangle(STAGE_X + 280, 600, 200, 18, COLORS.white).setRounded(9));
    const fill = this.keep(this.add.rectangle(STAGE_X + 180, 600, 0, 18, COLORS.green).setOrigin(0, 0.5).setRounded(9));
    this.holding = { held: 0, down: false };
    button.box.on('pointerdown', () => {
      this.holding.down = true;
      this.say([this.words.say.kitchen.blending()]);
    });
    const release = () => this.holding && (this.holding.down = false);
    button.box.on('pointerup', release);
    button.box.on('pointerout', release);
    this.holdEvent = this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        if (!this.holding) return;
        const { down } = this.holding;
        if (down) {
          // The motor whirs while the button is held.
          if (this.holding.held % 1500 === 0) play(this, 'kitchen-blend', { volume: 0.5 });
          this.holding.held += 50;
          fill.setSize(Math.min(200, (200 * this.holding.held) / HOLD_MS), 18);
        }
        // Let go, and the blender slows down and the whirl settles.
        this.blender.update(50, down, this.holding.held / HOLD_MS);
        if (this.holding.held >= HOLD_MS) {
          this.holdEvent.remove();
          back.setVisible(false);
          onDone();
        }
      },
    });
    this.events.once('shutdown', () => this.holdEvent && this.holdEvent.remove());
  }

  blended() {
    play(this, 'correct');
    this.holding = null;
    this.ding = true;
    // It spins down, smooth and pink, before the clean-up.
    const blender = this.blender;
    this.time.addEvent({ delay: 50, repeat: 16, callback: () => blender.active && blender.update(50, false, 1) });
    this.time.delayedCall(1100, () => this.startCleanup());
  }

  // ---- 6. one clean-up job ----
  startCleanup() {
    // What cooks stays in the corner, with its timer counting down.
    const left = this.cooking ? this.cooking.left : 0;
    this.clearStage();
    this.setStation('clean');
    if (this.cooking) {
      const small = drawAppliance(this, CORNER.x, CORNER.y, this.recipe.cook.appliance);
      small.box.setScale(0.45);
      this.keep(small.box);
      this.cornerDial = this.keep(this.add.text(CORNER.x, CORNER.y + 80, t('kitchen.minutes', { minutes: left }), textStyle(24, COLORS.ink, { backgroundColor: '#ffffff', padding: { x: 8, y: 2 } })).setOrigin(0.5));
    }
    const job = this.cleanupJob;
    if (job === 'putAway') {
      this.drawKitchen();
      this.leftovers = leftovers(this.recipe).map((ingredient, i) => {
        const picture = this.keep(food(this, 680 + i * 90, COUNTER_TOP + 60, ingredient, ITEM));
        picture.setInteractive({ useHandCursor: true }).on('pointerup', () => this.select(ingredient, picture));
        this.tag(`leftover:${ingredient.key}`, picture);
        return { ingredient, picture };
      });
      this.cleanLeft = this.leftovers.length;
      this.cleanFocus = this.leftovers[0] && this.leftovers[0].picture;
    } else if (job === 'dishes') {
      this.keep(drawCounter(this, 340, COUNTER_TOP, 920));
      const sink = drawSink(this, SINK_AT.x, SINK_AT.y, t('kitchen.sink'));
      this.keep(sink.box);
      const dishes = ['bowl', ...usedTools(this.measures)];
      this.cleanLeft = dishes.length;
      // Each dish is its picture (no words): tap it and it is thrown into the
      // sink. Smaller cups and spoons are drawn smaller.
      const spacing = Math.min(130, 860 / dishes.length);
      this.dishes = dishes.map((dish, i) => {
        const x = 800 + (i - (dishes.length - 1) / 2) * spacing;
        const y = COUNTER_TOP + 80;
        const entry = { dish, washed: false };
        const look = dish === 'bowl' ? { key: 'kitchen/bowl', emoji: '🥣', size: 100 } : TOOL_PICTURES[TOOLS[dish].family];
        const size = dish === 'bowl' ? 100 : look.size * 2.4 * (TOOL_SIZES[dish] || 1);
        entry.moves = this.keep(art(this, x, y, { key: look.key, emoji: look.emoji, size }).setDepth(6));
        entry.hit = entry.moves.setInteractive({ useHandCursor: true });
        entry.hit.on('pointerup', () => this.toSink(entry, sink));
        this.tag(`dish:${dish}`, entry.hit);
        return entry;
      });
      this.cleanFocus = this.dishes[0].hit;
    } else {
      this.keep(drawCounter(this, 340, COUNTER_TOP, 920));
      // Spills on the counter (juice, batter, crumbs), each scrubbed away
      // little by little with the sponge, which follows the finger.
      this.crumbs = DIRT.map(([x, y, color], i) => {
        const spot = this.keep(this.add.container(x, y));
        const rand = (n) => ((i * 7919 + n * 104729) % 1000) / 1000;
        spot.add(this.add.ellipse(0, 0, 96, 50, color, 0.55));
        for (let n = 0; n < 4; n++) spot.add(this.add.ellipse((rand(n) - 0.5) * 70, (rand(n + 4) - 0.5) * 26, 30 + rand(n + 8) * 26, 18 + rand(n + 12) * 14, color, 0.8));
        for (let n = 0; n < 5; n++) spot.add(this.add.circle((rand(n + 16) - 0.5) * 110, (rand(n + 20) - 0.5) * 50, 3 + rand(n + 24) * 4, 0x8a5a2b, 0.9));
        spot.dirt = 1;
        return spot;
      });
      this.cleanLeft = this.crumbs.length;
      this.cleanFocus = this.crumbs[0];
      this.sponge = this.keep(art(this, 390, COUNTER_TOP + 130, { key: 'kitchen/sponge', emoji: '🧽', size: 76 }).setDepth(20));
      this.spongeScale = this.sponge.scale;
      this.tweens.add({ targets: this.sponge, scale: this.spongeScale * 1.12, duration: 420, yoyo: true, repeat: -1 });
      this.counterZone = this.keep(this.add.zone(340, COUNTER_TOP, 920, 720 - COUNTER_TOP).setOrigin(0, 0));
      this.tag('counter', this.counterZone);
      let last = null;
      this.surface = new DragSurface(this, 340, COUNTER_TOP, 920, 720 - COUNTER_TOP, {
        onStart: (x, y) => {
          last = { x: 340 + x, y: COUNTER_TOP + y };
          this.tweens.killTweensOf(this.sponge);
          this.sponge.setScale(this.spongeScale);
          this.wipe(last.x, last.y, 0);
        },
        onMove: (x, y) => {
          const at = { x: 340 + x, y: COUNTER_TOP + y };
          this.wipe(at.x, at.y, last ? Math.hypot(at.x - last.x, at.y - last.y) : 0);
          last = at;
        },
        onEnd: () => {
          last = null;
        },
      });
    }
    this.say([this.words.say.kitchen.cleanup({ job })]);
    this.report(this.snapshot());
  }

  select(ingredient, picture) {
    if (this.selected) this.selected.picture.setScale(this.selected.scale);
    this.selected = { ingredient, picture, scale: picture.scale };
    picture.setScale(picture.scale * 1.25);
    this.cleanFocus = this.places[keptIn(ingredient)].doors[0];
    play(this, 'star', { volume: 0.3 });
    this.report({ selected: ingredient.key });
  }

  putAway(placeId) {
    if (!this.selected) return;
    const { ingredient, picture } = this.selected;
    if (keptIn(ingredient) !== placeId) {
      play(this, 'wrong');
      this.say([this.words.say.kitchen.wrongPlace()]);
      return;
    }
    this.selected = null;
    play(this, placeId === 'fridge' ? 'kitchen-fridge' : 'kitchen-cupboard', { volume: placeId === 'fridge' ? 0.35 : 0.6 });
    const place = this.places[placeId];
    picture.disableInteractive();
    this.tweens.add({ targets: picture, x: place.box.x, y: place.box.y, scale: 0.1, duration: 350, onComplete: () => picture.setVisible(false) });
    this.leftovers = this.leftovers.filter((left) => left.ingredient !== ingredient);
    this.cleanFocus = this.leftovers[0] && this.leftovers[0].picture;
    this.cleanStep();
  }

  toSink(entry, sink) {
    if (entry.washed) return;
    entry.washed = true;
    // Thrown in a high arc, spinning, into the basin: a splash of bubbles,
    // and it sinks out of sight under the water.
    const dish = entry.moves;
    dish.disableInteractive().setDepth(30);
    const from = { x: dish.x, y: dish.y, scale: dish.scale };
    const to = { x: sink.box.x + SINK_BASIN.x + Phaser.Math.Between(-50, 50), y: sink.box.y + SINK_BASIN.y };
    const height = 160 + Math.abs(to.x - from.x) * 0.25;
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 520,
      onUpdate: (tween) => {
        const p = tween.getValue();
        dish.setPosition(from.x + (to.x - from.x) * p, from.y + (to.y - from.y) * p - height * 4 * p * (1 - p));
        dish.setAngle(p * 360 * (to.x > from.x ? 1 : -1)).setScale(from.scale * (1 - 0.35 * p));
      },
      onComplete: () => {
        play(this, 'kitchen-clink', { volume: 0.6, detune: Phaser.Math.Between(-200, 200) });
        dish.setAngle(Phaser.Math.Between(-20, 20));
        for (let i = 0; i < 5; i++) {
          const bubble = this.keep(glyph(this, to.x + Phaser.Math.Between(-50, 50), to.y - Phaser.Math.Between(0, 30), '🫧', Phaser.Math.Between(26, 40)).setDepth(31));
          popIn(this, bubble);
          this.tweens.add({ targets: bubble, y: bubble.y - 60, alpha: 0, delay: 200 + i * 60, duration: 600 });
        }
        this.tweens.add({ targets: dish, y: to.y + 24, alpha: 0, delay: 250, duration: 450 });
      },
    });
    const next = this.dishes.find((other) => !other.washed);
    this.cleanFocus = next ? next.hit : null;
    this.cleanStep();
  }

  // The sponge moves to (x, y); spills under it fade by how far it rubbed.
  wipe(x, y, rubbed) {
    this.sponge.setPosition(x, y).setAngle(Math.sin((x + y) / 30) * 10);
    this.crumbs = this.crumbs.filter((spot) => {
      if (Math.hypot(spot.x - x, spot.y - y) > 75) return true;
      spot.dirt -= rubbed / WIPE_PER_SPOT;
      if (spot.dirt > 0) {
        spot.setAlpha(0.25 + spot.dirt * 0.75);
        return true;
      }
      this.tweens.add({ targets: spot, alpha: 0, scale: 0.6, duration: 200 });
      const shine = this.keep(glyph(this, spot.x, spot.y - 10, '✨', 44));
      popIn(this, shine);
      this.tweens.add({ targets: shine, alpha: 0, delay: 500, duration: 300 });
      play(this, 'star', { volume: 0.35, detune: 100 * (DIRT.length - this.crumbs.length) });
      this.cleanStep();
      return false;
    });
    this.cleanFocus = this.crumbs[0] || null;
    this.hint.reset();
  }

  cleanStep() {
    this.cleanLeft -= 1;
    this.report(this.snapshot());
    if (this.cleanLeft > 0 || this.cleaned) return;
    this.cleaned = true;
    if (this.surface) this.surface.setEnabled(false);
    this.addPoint();
    this.say([this.words.say.kitchen.cleaned()]);
    this.report(this.snapshot());
    // The timer hurries up once the clean-up is done.
    if (this.ding) this.time.delayedCall(900, () => this.ready());
    else if (this.cookTimer) this.cookTimer.timeScale = 6;
  }

  ready() {
    if (this.station === 'serve') return;
    // The timer already rang (the ding sound): the narrator just says so.
    if (this.recipe.cook.appliance !== 'blender') this.say([this.words.say.kitchen.ready()]);
    this.time.delayedCall(900, () => this.startServe());
  }

  // ---- 7. serve ----
  startServe() {
    this.clearStage();
    this.setStation('serve');
    this.keep(drawCounter(this, 340, COUNTER_TOP, 920));
    this.placed = [];
    const { serve } = this.recipe;
    if (serve.kind === 'stack') this.startStack(serve);
    else if (serve.kind === 'dress') this.startDress(serve);
    else this.startDecorate(serve);
  }

  // One big glass, and a row of things to put on it: the child chooses what
  // and how much (logic/kitchen.js dressSpot), takes things off again with a
  // tap, and taps ✓ when it looks right.
  startDress(serve) {
    this.dressed = [];
    this.cup = this.keep(this.servePicture(DRESS.x, DRESS.y, serve.dishPicture, serve.dish, DRESS.size).setDepth(DRESS_DEPTH.cup));
    this.tag('cup', this.cup);
    const spacing = Math.min(104, 860 / serve.choices.length);
    this.choiceCards = {};
    serve.choices.forEach((choice, i) => {
      const x = STAGE_X + (i - (serve.choices.length - 1) / 2) * spacing;
      const card = this.keep(this.add.rectangle(x, DRESS.cardsY, spacing - 10, 96, COLORS.white).setRounded(20).setStrokeStyle(4, 0xe5d3b3));
      const picture = this.keep(this.servePicture(x, DRESS.cardsY, choice.picture, choice.emoji, 66));
      // Only a tap that starts on the card: a wipe from the clean-up can end here.
      card.setInteractive({ useHandCursor: true }).on('pointerdown', () => (card.pressed = true));
      card.on('pointerout', () => (card.pressed = false));
      card.on('pointerup', () => {
        if (card.pressed) this.dress(serve, choice, card);
        card.pressed = false;
      });
      this.tag(`deco:${choice.id}`, card);
      this.choiceCards[choice.id] = { card, picture };
      if (i === 0) this.serveFocus = card;
    });
    this.dressDone = this.keep(new Button(this, 1150, 420, { label: t('kitchen.done'), width: 170, height: 76, fontSize: 26, color: COLORS.green, onTap: () => this.served() }));
    this.dressDone.setVisible(false);
    this.tag('serve-done', this.dressDone.box);
    this.say([this.words.say.kitchen.dress()]);
    this.report(this.snapshot());
  }

  // Where a spot is, around the glass: [x, y, size, angle, depth].
  dressPlace({ place, spot }) {
    const cx = DRESS.x;
    const w = DRESS.size * DRESS.glass.width;
    const h = DRESS.size * DRESS.glass.height;
    const top = DRESS.y - h / 2;
    const cream = this.dressed.some((one) => one.place === 'cap');
    switch (place) {
      case 'back':
        return spot === 0 ? [cx + w * 0.18, top - h * 0.1, h * 0.55, 8, DRESS_DEPTH.back] : [cx - w * 0.24, top - h * 0.16, h * 0.45, -14, DRESS_DEPTH.back];
      case 'cap':
        return [cx, top - h * 0.1, w * 1.05, 0, DRESS_DEPTH.cap];
      case 'rim':
        return [[cx - w * 0.48, top + h * 0.02, -20], [cx + w * 0.48, top + h * 0.02, 20], [cx - w * 0.22, top + h * 0.05, -8], [cx + w * 0.22, top + h * 0.05, 8]].map(([x, y, angle]) => [x, y, w * 0.42, angle, DRESS_DEPTH.rim])[spot];
      default: {
        const lift = cream ? h * 0.14 : 0;
        const [dx, dy] = [[-0.2, 0], [0.2, 0], [0, -0.05], [-0.1, 0.04], [0.1, 0.04], [0, 0.02]][spot];
        return [cx + dx * w, top + dy * h - lift - h * 0.02, w * 0.3, (spot % 2 ? 1 : -1) * 15, DRESS_DEPTH.top];
      }
    }
  }

  dress(serve, choice, card) {
    if (this.station !== 'serve') return;
    const spot = dressSpot(serve.choices, this.dressed, choice.id);
    if (!spot) {
      // On already (one straw), or no room left there.
      this.tweens.add({ targets: card, angle: { from: -6, to: 6 }, duration: 60, yoyo: true, repeat: 2, onComplete: () => card.setAngle(0) });
      return;
    }
    const [x, y, size, angle, depth] = this.dressPlace(spot);
    const piece = this.keep(this.servePicture(card.x, card.y, choice.picture, choice.emoji, size).setDepth(depth));
    const scale = piece.scale;
    piece.setScale(scale * 0.4);
    this.tweens.add({ targets: piece, x, y, angle, scale, duration: 380, ease: 'Back.easeOut' });
    const entry = { id: choice.id, ...spot, piece };
    this.dressed.push(entry);
    this.placed = this.dressed;
    piece.setInteractive({ useHandCursor: true }).on('pointerup', () => this.undress(entry));
    play(this, 'star', { detune: 60 * this.dressed.length });
    this.dressDone.setVisible(true);
    this.serveFocus = this.dressDone.box;
    this.tagDressed();
    this.hint.reset();
    this.report(this.snapshot());
  }

  // Tapped on the glass: it goes back to its card.
  undress(entry) {
    if (this.station !== 'serve') return;
    this.dressed = this.dressed.filter((one) => one !== entry);
    this.placed = this.dressed;
    const { card } = this.choiceCards[entry.id];
    entry.piece.disableInteractive();
    this.tweens.add({ targets: entry.piece, x: card.x, y: card.y, scale: entry.piece.scale * 0.4, alpha: 0, duration: 260, onComplete: () => entry.piece.destroy() });
    play(this, 'star', { volume: 0.3, detune: -300 });
    this.dressDone.setVisible(this.dressed.length > 0);
    this.serveFocus = this.dressed.length ? this.dressDone.box : this.choiceCards[this.recipe.serve.choices[0].id].card;
    this.tagDressed();
    this.report(this.snapshot());
  }

  tagDressed() {
    this.dressed.forEach((entry, i) => this.tag(`dressed:${i}`, entry.piece));
  }

  startDecorate(serve) {
    const plates = serve.plates;
    const perPlate = serve.count / plates;
    const spacing = Math.min(150, 760 / plates);
    this.plates = Array.from({ length: plates }, (_, i) => {
      const x = STAGE_X + (i - (plates - 1) / 2) * spacing;
      const size = plates === 1 ? 240 : Math.min(120, spacing - 10);
      const y = COUNTER_TOP - size * 0.42;
      const picture = this.keep(this.servePicture(x, y, serve.dishPicture, serve.dish, size));
      return { x, y, size, picture, items: 0 };
    });
    this.plates.forEach((plate, i) => this.tag(`plate:${i}`, plate.picture));
    this.serveFocus = this.plates[0].picture;
    const area = () => new Phaser.Geom.Rectangle(STAGE_X - 440, 240, 880, COUNTER_TOP - 220);
    this.tray = new DragTray(this, STAGE_X - 60, 640, {
      draw: (scene, x, y, size) => art(scene, x, y, { key: serve.itemPicture, emoji: serve.item, size }),
      label: '',
      target: area,
      onDrop: (x, y) => this.decorate(serve, area().x + x, area().y + y, perPlate),
    });
    this.tag('tray', this.tray.box);
    const item = this.words.DECORATIONS[serve.item];
    this.say([this.words.say.kitchen.decorate({ count: serve.count, item })]);
    this.report(this.snapshot());
  }

  decorate(serve, x, y, perPlate) {
    // The nearest plate with room.
    const open = this.plates.filter((plate) => plate.items < perPlate);
    if (!open.length) return;
    const plate = open.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best));
    plate.items += 1;
    this.placed.push(plate);
    play(this, 'star', { detune: 60 * this.placed.length });
    if (serve.replace) {
      plate.picture.destroy();
      plate.picture = this.keep(this.servePicture(plate.x, plate.y, serve.itemPicture, serve.item, plate.size));
      popIn(this, plate.picture);
    } else {
      const spread = perPlate > 1 ? plate.size * 0.32 : 0;
      const angle = (plate.items / perPlate) * Math.PI * 2;
      const top = plate.size > 200 ? 0 : -plate.size * 0.3;
      const piece = this.keep(this.servePicture(plate.x + Math.cos(angle) * spread, plate.y + top + Math.sin(angle) * spread * 0.6, serve.itemPicture, serve.item, perPlate > 1 ? 34 : Math.min(56, plate.size * 0.5)));
      popIn(this, piece);
    }
    this.serveFocus = (open.find((p) => p.items < perPlate) || {}).picture || null;
    this.report(this.snapshot());
    if (this.placed.length === serve.count) this.served();
  }

  startStack(serve) {
    this.stackY = COUNTER_TOP - 24;
    const options = [...new Set(serve.layers)];
    this.layerButtons = {};
    options.forEach((layer, i) => {
      const x = STAGE_X + 160 + (i % 2) * 120;
      const y = 330 + Math.floor(i / 2) * 120;
      const button = this.keep(this.servePicture(x, y, (serve.pictures || [])[serve.layers.indexOf(layer)], layer, 90));
      button.setInteractive({ useHandCursor: true }).on('pointerup', () => this.stack(serve, layer, button));
      this.tag(`layer:${layer}`, button);
      this.layerButtons[layer] = button;
      if (layer === serve.layers[0]) this.serveFocus = button;
    });
    this.say([this.words.say.kitchen.stack()]);
    this.report(this.snapshot());
  }

  stack(serve, layer, button) {
    if (this.placed.length >= serve.layers.length) return;
    if (!stackCheck(serve.layers, this.placed, layer)) {
      this.mistakes.serve += 1;
      play(this, 'wrong');
      oops(this, button.x, button.y, { shake: false });
      this.say([this.words.say.kitchen.wrongLayer()]);
      this.report(this.snapshot());
      return;
    }
    this.placed.push(layer);
    play(this, 'star', { detune: 80 * this.placed.length });
    // Each layer squashed flat, dropping onto the one below.
    const piece = this.keep(this.servePicture(STAGE_X - 160, this.stackY - 120, (serve.pictures || [])[this.placed.length - 1], layer, 120));
    piece.setScale(piece.scaleX, piece.scaleY * 0.42).setDepth(this.placed.length);
    this.tweens.add({ targets: piece, y: this.stackY, duration: 260, ease: 'Bounce.easeOut' });
    this.stackY -= 30;
    const next = serve.layers[this.placed.length];
    this.serveFocus = this.layerButtons[next] || null;
    this.report(this.snapshot());
    if (this.placed.length === serve.layers.length) this.served();
  }

  // A serving picture (kitchen/serve/<name>, named in the recipe's `serve`),
  // or its emoji when there is none.
  servePicture(x, y, key, emoji, size) {
    return art(this, x, y, { key: key || null, emoji, size });
  }

  served() {
    if (this.station === 'done') return;
    if (!this.mistakes.serve) this.addPoint();
    this.hint.pause();
    if (this.tray) this.tray.setVisible(false);
    if (this.dressDone) this.dressDone.setVisible(false);
    Object.values(this.choiceCards || {}).forEach(({ card, picture }) => card.disableInteractive() && picture.setAlpha(0.5));
    const friend = this.keep(glyph(this, 1185, 250, this.friendEmoji, 100));
    popIn(this, friend);
    celebrate(this, STAGE_X, 400, { count: 30 });
    play(this, 'correct');
    this.say([this.words.say.kitchen.served()]);
    this.station = 'done';
    this.report({ ...this.snapshot(), station: 'done', done: true });
    this.time.delayedCall(SERVE_MS, () => this.finishRound(this.skill.id, this.points, POINTS_PER_RECIPE));
  }

  addPoint() {
    this.points += 1;
    this.showPoints();
    pulse(this, this.headerCounter, { to: 1.18 });
  }

  // One recipe a round, so the header shows just the stars.
  showPoints() {
    this.headerCounter.setText(`⭐ ${this.points}`);
  }
}

function getIngredient(recipe, key) {
  return recipe.ingredients.find((ingredient) => ingredient.key === key);
}

function recipeOf(skillId) {
  const skill = getSkill(skillId);
  return (skill && getRecipe(skill.recipe)) || RECIPES[0];
}
