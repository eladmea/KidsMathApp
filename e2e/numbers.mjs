// Walkthrough: the Number Island block games. Block Tower for ages 3-4 (a
// wrong block falls on its own, the top block lifts off, drag and tap both
// work) and Tall Tower for ages 5-6 (a wrong block brings the whole tower
// down). Balance Scale for ages 7-8 (sums; too heavy, take blocks back,
// drag) and 9-10 (equal groups, a missing block). Number Pairs alone on the
// island (a miss, a memory slip, number words) and from the Games list against
// a friend and the buddy. Block Fit with digits (ages 3-4 and 5-6). Make 10
// (ages 5-6: a drop that makes no pair, pairs that pop, a whole round) and
// Make 20 (ages 7-8). Connect the Dots for ages 3-4 (a wrong dot, a finger
// sliding from dot to dot, a whole round) and skip counting (ages 7-8).
// Number Defense (ages 7-8: the map picker, building, a wave, an upgrade, a
// bug that gets through, the speed button, the boss, stars, a whole round;
// ages 9-10: the bigger tables). Skip Count Snake (ages 7-8: it waits for a
// tap, the arrow keys steer it, the next number makes it longer and is said).
// Half Beat Runner (ages 9-10: jumping on the beat, halves said out loud, a
// night part, bumps back to the flag, the night lifting, a whole round).
//   node e2e/numbers.mjs <screenshotDir> <width> <height> <label>
import { PASSED, drawAllDots, open, seedPlayers, sleep } from './helpers.mjs';
import { SLING, TOWERS, aimAt } from '../src/logic/flingFort.js';

const [dir, width, height, label] = [process.argv[2] || '.', Number(process.argv[3] || 844), Number(process.argv[4] || 390), process.argv[5] || 'phone'];
const t = await open({ width, height, label });
const { check, state, waitFor, tap } = t;
const results = () => waitFor(() => window.__mathplay.scene === 'Results' && window.__mathplay.state.step === 'results', null, 15000);

await seedPlayers(
  t,
  [{ name: 'Mia', age: 4, avatar: '🦁' }, { name: 'Leo', age: 6, avatar: '🐯' }, { name: 'Sam', age: 8, avatar: '🦊' }, { name: 'Ada', age: 10, avatar: '🦉' }],
  { Mia: { 'math-more-less': PASSED, 'math-count-5': PASSED, 'math-write-1-5': PASSED }, Leo: { 'math-bigger-number': PASSED, 'math-add-10': PASSED }, Sam: { 'math-add-20': PASSED, 'math-skip-count': PASSED, 'math-mult-2-5-10': PASSED }, Ada: { 'math-mult-10': PASSED } },
  '?fast'
);
await t.waitScene('Profiles');

async function openSkill(player, skill, scene = 'BlockTower') {
  if ((await t.scene()) !== 'Profiles') {
    await tap('switch-player');
    await t.waitScene('Profiles');
  }
  await tap(`player:${player}`);
  await t.waitScene('WorldMap');
  await tap('island:math');
  await t.waitScene('Island');
  await sleep(200);
  const status = (await state()).skills.find((x) => x.id === skill).status;
  check(`${skill} is open on Number Island`, status === 'ready', status);
  await tap(`skill:${skill}`);
  await t.waitScene(scene);
}

// Waits until the tower has `count` blocks and nothing is moving.
const settled = (count) => waitFor((n) => window.__mathplay.state.step === 'build' && window.__mathplay.state.stack.length === n, count, 8000);
const towerReady = (index) => waitFor((i) => window.__mathplay.state.step === 'build' && window.__mathplay.state.tower === i && window.__mathplay.state.stack.length === 0, index, 8000);

// Taps the blocks still in the tray from the biggest down.
// The tower is finished once it says 'done' or the next tower is up (at test
// speed 'done' can pass between two looks).
async function buildRest() {
  const s = await state();
  const tower = s.tower;
  const left = s.blocks.filter((b) => b.place === 'tray').sort((a, b) => b.length - a.length);
  let count = s.stack.length;
  for (const block of left) {
    await tap(`block:${block.id}`);
    count += 1;
    // A tap lost on a busy machine: tap again, but only if the block is
    // still in the tray (a second tap on a placed block would lift it off).
    const placed = (n) => waitFor(([id, k, i]) => window.__mathplay.state.step === 'done' || window.__mathplay.state.tower !== i || window.__mathplay.scene !== 'BlockTower' || (window.__mathplay.state.step === 'build' && window.__mathplay.state.stack.length === k && window.__mathplay.state.blocks.find((b) => b.id === id).place === 'tower'), [block.id, n, tower], 3000);
    await placed(count).catch(async () => {
      if ((await state()).blocks.find((b) => b.id === block.id).place === 'tray') await tap(`block:${block.id}`);
      await placed(count).catch(() => settled(count));
    });
  }
  await waitFor((i) => window.__mathplay.state.step === 'done' || window.__mathplay.state.tower !== i || window.__mathplay.scene !== 'BlockTower', tower, 8000);
}

// Plays a tower that starts biggest, smallest, then a middle one: wrong.
async function wrongMove() {
  const s = await state();
  const sorted = [...s.blocks].sort((a, b) => b.length - a.length);
  await tap(`block:${sorted[0].id}`);
  await settled(1);
  await tap(`block:${sorted[sorted.length - 1].id}`);
  await settled(2);
  await tap(`block:${sorted[1].id}`);
  await waitFor(() => window.__mathplay.state.step === 'wrong', null, 8000);
  await sleep(60);
  await t.shot(dir, `n-${s.level}-falling`);
  await waitFor(() => window.__mathplay.state.step === 'build', null, 8000);
  return { sorted, after: await state() };
}

// ---- Block Tower (ages 3-4) ----
await openSkill('Mia', 'math-block-tower');
await towerReady(0);
await sleep(200);
await t.shot(dir, 'n1-tower-start');
let { sorted, after } = await wrongMove();
check('tower 3-4: a block on a smaller one falls on its own', JSON.stringify(after.stack) === JSON.stringify([sorted[0].length, sorted[sorted.length - 1].length]), JSON.stringify(after.stack));
// Lift the small one off the top, then finish biggest-first.
await tap(`block:${sorted[sorted.length - 1].id}`);
await settled(1);
check('tower 3-4: the top block lifts off again', (await state()).stack.length === 1);
await buildRest();
check('tower 3-4: a tower with a fall scores nothing', (await state()).score === 0);

// Tower 2: drag the biggest block onto the tower instead of tapping.
await towerReady(1);
let s = await state();
const biggest = [...s.blocks].sort((a, b) => b.length - a.length)[0];
const from = await t.box(`block:${biggest.id}`);
const to = await t.mp(({ x, y }) => window.__mathplay.toPage(x, y), s.drop);
await t.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
await t.page.mouse.down();
await t.page.mouse.move(to.x, to.y, { steps: 8 });
await t.page.mouse.up();
await settled(1);
check('tower 3-4: a block can be dragged onto the tower', (await state()).stack[0] === biggest.length);
await buildRest();
check('tower 3-4: a clean tower scores', (await state()).score === 1);
await t.shot(dir, 'n2-tower-done');
for (let i = 2; i < s.total; i++) {
  await towerReady(i);
  await buildRest();
}
await results();
s = await state();
check('tower 3-4: the round ends on Results', s.score === s.total - 1, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Tall Tower (ages 5-6) ----
await openSkill('Leo', 'math-block-tower-10');
await towerReady(0);
await sleep(200);
await t.shot(dir, 'n3-tall-start');
s = await state();
check('tall tower: blocks up to 10, 4 or more of them', s.blocks.length >= 4 && s.blocks.every((b) => b.length <= 10));
({ after } = await wrongMove());
check('tall tower: a wrong block brings the whole tower down', after.stack.length === 0 && after.blocks.every((b) => b.place === 'tray'), JSON.stringify(after.stack));
await buildRest();
for (let i = 1; i < s.total; i++) {
  await towerReady(i);
  await buildRest();
}
await results();
s = await state();
check('tall tower: the round ends on Results', s.score === s.total - 1, `${s.score}/${s.total}`);

await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Balance Scale ----
const onRight = (count) => waitFor((n) => window.__mathplay.state.right.length === n, count, 8000);
const puzzleReady = (index) => waitFor((i) => window.__mathplay.state.step === 'play' && window.__mathplay.state.puzzle === i, index, 8000);

// Waits for the puzzle to be solved (or already replaced by the next one:
// at test speed "solved" lasts a moment).
const solvedOrNext = (index) => waitFor((i) => window.__mathplay.state.step === 'solved' || window.__mathplay.state.puzzle !== i || window.__mathplay.scene !== 'BalanceScale', index, 8000);

// Taps the answer's blocks onto the right pan.
async function balance() {
  const s = await state();
  const puzzleAt = s.puzzle;
  const used = new Set();
  let count = s.right.length;
  for (const weight of s.answer) {
    const block = s.tray.find((b) => b.weight === weight && b.place === 'tray' && !used.has(b.id));
    used.add(block.id);
    await tap(`weight:${block.id}`);
    count += 1;
    await onRight(count);
  }
  await solvedOrNext(puzzleAt);
}

async function playScale(player, skill) {
  await openSkill(player, skill, 'BalanceScale');
  await puzzleReady(0);
  await sleep(300);
  await t.shot(dir, `n-${skill}-start`);
  let s = await state();
  // Blocks on the right pan until it is too heavy (skipping any block that
  // would balance it exactly).
  const goal = s.left.reduce((a, b) => a + b, 0);
  let sum = s.right.reduce((a, b) => a + b, 0);
  const placed = [];
  for (const block of s.tray) {
    if (sum + block.weight === goal) continue;
    await tap(`weight:${block.id}`);
    placed.push(block.id);
    sum += block.weight;
    await waitFor((n) => window.__mathplay.state.right.reduce((a, b) => a + b, 0) === n, sum, 8000);
    if (sum > goal) break;
  }
  await waitFor(() => window.__mathplay.state.step === 'heavy', null, 8000);
  await sleep(300);
  await t.shot(dir, `n-${skill}-heavy`);
  s = await state();
  check(`${skill}: a pan heavier than the other side says so`, s.right.reduce((a, b) => a + b, 0) > s.left.reduce((a, b) => a + b, 0));
  // Take them back off, newest first: that only passes through states
  // already seen, none of them level.
  for (const id of placed.reverse()) await tap(`weight:${id}`);
  await waitFor(() => window.__mathplay.state.tray.every((b) => b.place === 'tray'), null, 8000);
  check(`${skill}: blocks tap back off the pan`, true);
  await balance();
  s = await state();
  check(`${skill}: balancing after too heavy scores nothing`, s.score === 0, JSON.stringify({ score: s.score, step: s.step, left: s.left, right: s.right, puzzle: s.puzzle }));
  // Puzzle 2: drag the first answer block onto the pan.
  await puzzleReady(1);
  s = await state();
  const puzzleAt = s.puzzle;
  const first = s.tray.find((b) => b.weight === s.answer[0]);
  const from = await t.box(`weight:${first.id}`);
  const to = await t.mp(({ x, y }) => window.__mathplay.toPage(x, y), s.drop);
  await t.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await t.page.mouse.down();
  await t.page.mouse.move(to.x, to.y, { steps: 8 });
  await t.page.mouse.up();
  await onRight(s.right.length + 1);
  check(`${skill}: a block can be dragged onto the pan`, (await state()).right.includes(first.weight));
  await waitFor(() => ['play', 'solved'].includes(window.__mathplay.state.step), null, 8000);
  if ((await state()).step !== 'solved') {
    // The rest of the answer, by tapping.
    const rest = { ...(await state()) };
    const used = new Set([first.id]);
    let count = rest.right.length;
    for (const weight of rest.answer.slice(1)) {
      const block = rest.tray.find((b) => b.weight === weight && b.place === 'tray' && !used.has(b.id));
      used.add(block.id);
      await tap(`weight:${block.id}`);
      count += 1;
      await onRight(count);
    }
    await solvedOrNext(puzzleAt);
  }
  await sleep(150);
  await t.shot(dir, `n-${skill}-balanced`);
  s = await state();
  for (let i = 2; i < s.total; i++) {
    await puzzleReady(i);
    if (i === s.total - 1) {
      await sleep(300);
      await t.shot(dir, `n-${skill}-last`);
    }
    await balance();
  }
  await results();
  s = await state();
  check(`${skill}: the round ends on Results`, s.score === s.total - 1, `${s.score}/${s.total}`);
  await tap('map');
  await t.waitScene('Island');
  await tap('back');
  await t.waitScene('WorldMap');
}

await playScale('Sam', 'math-balance');
await playScale('Ada', 'math-balance-times');

// ---- Number Pairs ----
const turnReady = () => waitFor(() => window.__mathplay.scene !== 'NumberPairs' || ['play', 'buddy', 'over', 'done'].includes(window.__mathplay.state.step), null, 15000);
const partnerOf = (s, card) => s.cards.find((c) => c.id !== card.id && c.value === card.value);

// Turns over two cards and waits for the answer (and the next turn).
// Waits on the count of judged turns, not the 'pair' step: that lasts half a
// second, which a busy machine can miss.
// Each card is tapped until the game shows it turned up (a tap the game
// ignored, as it finished the last turn, is tapped again; a card already up
// ignores taps, so a second tap is safe).
async function turnUp(id, count) {
  for (let tries = 0; tries < 3; tries++) {
    await tap(`card:${id}`);
    const up = await t.page
      .waitForFunction(([card, n]) => (window.__mathplay.state.up || []).length === n && window.__mathplay.state.up.includes(card), [id, count], { timeout: 2000 })
      .then(() => true, () => false);
    if (up) return;
  }
  await waitFor(([card, n]) => (window.__mathplay.state.up || []).length === n && window.__mathplay.state.up.includes(card), [id, count], 2000);
}

async function flip(a, b) {
  const before = (await state()).judged || 0;
  await turnUp(a, 1);
  await turnUp(b, 2);
  await waitFor((before) => (window.__mathplay.state.judged || 0) > before, before, 8000);
  const { result } = await state();
  await turnReady();
  return result;
}

// Finds every pair still face down (whenever it is the child's turn).
async function findAll() {
  for (let guard = 0; guard < 40; guard++) {
    await turnReady();
    const s = await state();
    // The game is over, or already showing Results.
    if (['over', 'done'].includes(s.step) || !s.cards || (await t.scene()) !== 'NumberPairs') return;
    if (s.step === 'buddy') {
      await waitFor(() => window.__mathplay.state.step !== 'buddy', null, 15000);
      continue;
    }
    const card = s.cards.find((c) => c.status === 'hidden');
    await flip(card.id, partnerOf(s, card).id);
  }
}

// Alone on the island (ages 3-4): one miss, then one slip, then the rest.
await openSkill('Mia', 'math-pairs', 'NumberPairs');
await waitFor(() => window.__mathplay.state.step === 'peek', null, 8000);
await sleep(60);
await t.shot(dir, 'n-pairs-peek');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
s = await state();
check('pairs 3-4: 4 pairs of dots and numerals', s.total === 4 && s.cards.every((c) => ['dots', 'numeral'].includes(c.face)));
const [a] = s.cards;
const b = s.cards.find((c) => c.value !== a.value);
check('pairs: two different numbers are a miss', (await flip(a.id, b.id)) === 'miss');
await waitFor(() => window.__mathplay.state.cards.every((c) => c.status === 'hidden'), null, 8000);
check('pairs: a miss turns both cards back over', true);
// b's partner was never seen, but its own partner (b) was: picking it and
// then not b is a slip.
const slipFirst = partnerOf(s, b);
const slipSecond = s.cards.find((c) => c.id !== b.id && c.id !== slipFirst.id && c.value !== slipFirst.value);
await flip(slipFirst.id, slipSecond.id);
check('pairs: missing a partner already seen is a slip', (await state()).slips === 1, String((await state()).slips));
// A found pair flies to the pile by the counter; the counter goes up as it lands.
s = await state();
const kept = s.cards.find((c) => c.status === 'hidden');
check('pairs: a found pair is kept', (await flip(kept.id, partnerOf(s, kept).id)) === 'pair');
await waitFor(() => window.__mathplay.state.shown[1] === 1, null, 8000).catch(() => {});
s = await state();
check('pairs: the pair goes to the pile, then the count goes up', s.piles[1] === 2 && s.shown[1] === 1, JSON.stringify({ piles: s.piles, shown: s.shown }));
await t.shot(dir, 'n-pairs-pile');
await findAll();
await results();
s = await state();
check('pairs 3-4: one slip still earns every point', s.score === s.total, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// Number words (ages 7-8): no head start.
await openSkill('Sam', 'math-pairs-words', 'NumberPairs');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
s = await state();
check('pairs 7-8: numerals and words, 8 pairs', s.total === 8 && s.cards.some((c) => c.face === 'word'));
const word = s.cards.find((c) => c.face === 'word');
await tap(`card:${word.id}`);
await sleep(300);
await t.shot(dir, 'n-pairs-words');
await tap(`card:${partnerOf(s, word).id}`);
await turnReady();
await findAll();
await results();
s = await state();
check('pairs 7-8: every pair found, full marks', s.score === s.total, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// From the Games list: with a friend, then with the buddy.
async function openPairsGame(mode) {
  await tap('games');
  await t.waitScene('Games');
  await tap('game:number-pairs');
  await t.waitScene('GameSetup');
  await tap(`mode:${mode}`);
  await waitFor((m) => window.__mathplay.state.mode === m, mode);
  await tap('start');
  await t.waitScene('NumberPairs');
}
await openPairsGame('duo');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
s = await state();
check('pairs with a friend: player 1 starts', s.versus && s.turn === 1);
const x = s.cards[0];
const y = s.cards.find((c) => c.value !== x.value);
await flip(x.id, y.id);
check('pairs with a friend: a miss passes the turn', (await state()).turn === 2);
await findAll();
await waitFor(() => window.__mathplay.state.step === 'over', null, 8000);
s = await state();
await sleep(300);
await t.shot(dir, 'n-pairs-duo-over');
check('pairs with a friend: player 2 found every pair and wins', s.winner === 2 && s.pairs[2] === s.total, JSON.stringify(s.pairs));
await tap('map');
await t.waitScene('GameSetup');
await tap('back');
await t.waitScene('Games');
await tap('back');
await t.waitScene('WorldMap');

await openPairsGame('solo');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
s = await state();
const m1 = s.cards[0];
const m2 = s.cards.find((c) => c.value !== m1.value);
await tap(`card:${m1.id}`);
await tap(`card:${m2.id}`);
await waitFor(() => window.__mathplay.state.step === 'buddy', null, 8000);
check('pairs with the buddy: a miss gives the buddy a turn', (await state()).turn === 2);
await waitFor(() => window.__mathplay.state.up && window.__mathplay.state.up.length === 2 && window.__mathplay.state.turn === 2, null, 8000);
await sleep(150);
await t.shot(dir, 'n-pairs-buddy');
check('pairs with the buddy: the buddy turns over two cards by itself', true);
await findAll();
await waitFor(() => window.__mathplay.state.step === 'over', null, 15000);
s = await state();
check('pairs with the buddy: the game ends with every pair found', s.found === s.total && s.pairs[1] + s.pairs[2] === s.total, JSON.stringify(s.pairs));


// ---- Block Fit helpers ----
// Drags a piece by its middle to a point in game coordinates.
async function dragPiece(id, to) {
  const from = await t.box(`piece:${id}`);
  const p = await t.mp(({ x, y }) => window.__mathplay.toPage(x, y), to);
  await t.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await t.page.mouse.down();
  await t.page.mouse.move(p.x, p.y, { steps: 8 });
  await t.page.mouse.up();
  await sleep(120);
}

// Fills the shape: turns each piece back the way it was cut, then drags it
// to where it goes.
async function fillShape() {
  const shape = (await state()).index;
  // Still on this shape, and not filled yet?
  const playing = () => state().then((s) => s.step === 'play' && s.index === shape);
  for (let guard = 0; guard < 20; guard++) {
    const s = await state();
    if (!(await playing())) break;
    const piece = s.pieces.find((p) => !p.placed);
    if (!piece) break;
    for (let k = piece.turns; k % 4 !== 0; k++) {
      await tap(`piece:${piece.id}`);
      await waitFor(([id, n]) => window.__mathplay.state.pieces.find((p) => p.id === id).turns === n, [piece.id, (k + 1) % 4], 4000);
    }
    await sleep(250);
    await dragPiece(piece.id, piece.target);
    await waitFor(([id, n]) => window.__mathplay.state.step !== 'play' || window.__mathplay.state.index !== n || window.__mathplay.state.pieces.find((p) => p.id === id).placed, [piece.id, shape], 4000);
  }
  await waitFor((n) => window.__mathplay.state.step === 'done' || window.__mathplay.state.index !== n || window.__mathplay.scene !== 'BlockFit', shape, 8000);
}

async function fillRest(from) {
  const { total } = await state();
  for (let i = from; i < total; i++) {
    await waitFor((n) => window.__mathplay.state.step === 'play' && window.__mathplay.state.index === n && window.__mathplay.state.pieces, i, 8000);
    await sleep(300);
    await fillShape();
  }
}

// From the buddy game's end card back to the players.
await tap('map');
await t.waitScene('GameSetup');
await tap('back');
await t.waitScene('Games');
await tap('back');
await t.waitScene('WorldMap');

// Ages 3-4: outlines show where blocks go; one block dropped off the shape.
await openSkill('Mia', 'math-block-fit', 'BlockFit');
await waitFor(() => window.__mathplay.state.step === 'play' && window.__mathplay.state.pieces, null, 8000);
await sleep(300);
await t.shot(dir, 'n-fit-start');
s = await state();
check('fit 3-4: a digit to cover', ['0', '1', '4', '7'].includes(s.shape) && s.pieces.every((p) => p.turns === 0), s.shape);
await dragPiece(s.pieces[0].id, { x: 60, y: 690 });
await waitFor(() => window.__mathplay.state.lastDrop === 'miss', null, 4000);
s = await state();
check('fit: a block dropped where it does not fit goes back to the tray', s.misses === 1 && !s.pieces[0].placed);
const firstShape = s.shape;
await fillShape();
s = await state();
check('fit: every block in place fills the shape', s.step === 'done' || s.index === 1, `${s.step} ${s.index}`);
check('fit: a shape with a miss scores nothing', s.score === 0);
await waitFor(() => window.__mathplay.state.answer || window.__mathplay.state.index !== 0, null, 8000);
{
  const spoken = await t.spoken();
  const asked = spoken.lastIndexOf('Nice! What number is it?');
  const word = { 0: 'Zero!', 1: 'One!', 4: 'Four!', 7: 'Seven!' }[firstShape];
  check('fit: a filled shape asks what number it is, then says it', asked >= 0 && spoken[asked + 1] === word, spoken.slice(-3).join(' | '));
}
await fillRest(1);
await results();
s = await state();
check('fit 3-4: the round ends on Results', s.score === s.total - 1, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// Ages 5-6: any digit, no outlines.
await openSkill('Leo', 'math-block-fit-10', 'BlockFit');
await waitFor(() => window.__mathplay.state.step === 'play' && window.__mathplay.state.pieces, null, 8000);
await sleep(300);
await t.shot(dir, 'n-fit-digits');
await fillRest(0);
await results();
s = await state();
check('fit 5-6: every digit filled cleanly', s.score === s.total, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Make 10 (ages 5-6) ----
// Taps the column where the waiting number pops, or else the emptiest one.
async function dropNext() {
  const s = await state();
  const column = s.popColumns.length ? s.popColumns[0] : s.jar.map((col, i) => [col.length, i]).sort((a, b) => a[0] - b[0])[0][1];
  await tap(`column:${column}`);
  await waitFor((n) => window.__mathplay.scene !== 'MakeTen' || window.__mathplay.state.step === 'done' || (window.__mathplay.state.step === 'play' && window.__mathplay.state.dropsLeft === n), s.dropsLeft - 1, 8000);
}

await openSkill('Leo', 'math-make-10', 'MakeTen');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
await sleep(300);
await t.shot(dir, 'n-make-ten');
s = await state();
check('make 10: a few numbers wait in the jar, none a pair yet', s.target === 10 && s.jar.flat().length === 4 && s.made === 0 && s.next >= 1 && s.next <= 9, JSON.stringify(s.jar));
{
  // A column where the number does not pop (there is always one: 5 columns,
  // and a number has at most a few partners next to it).
  const quiet = [0, 1, 2, 3, 4].find((c) => !s.popColumns.includes(c) && s.jar[c].length < 5);
  await tap(`column:${quiet}`);
  await waitFor((n) => window.__mathplay.state.step === 'play' && window.__mathplay.state.dropsLeft === n, s.dropsLeft - 1, 8000);
  const after = await state();
  check('make 10: a number with no partner beside it stays in the jar', after.made === 0 && after.jar[quiet].length === s.jar[quiet].length + 1, JSON.stringify(after.jar));
}
for (let guard = 0; guard < 25 && (await t.scene()) === 'MakeTen' && (await state()).step === 'play'; guard++) await dropNext();
{
  const spoken = await t.spoken();
  const merges = spoken.filter((line) => /^\d+ and \d+ make 10!$/.test(line));
  check('make 10: each pair that pops says its sum', merges.length >= 1 && merges.every((line) => line.match(/\d+/g).slice(0, 2).reduce((a, b) => a + Number(b), 0) === 10), merges.slice(0, 3).join(' | '));
}
await results();
s = await state();
check('make 10: the round ends on Results with a point for each pair', s.score >= 1 && s.total === 6, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Make 20 (ages 7-8) ----
await openSkill('Sam', 'math-make-20', 'MakeTen');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
await sleep(300);
await t.shot(dir, 'n-make-twenty');
s = await state();
check('make 20: numbers up to 19 that make 20', s.target === 20 && [...s.jar.flat(), s.next].every((n) => n >= 1 && n <= 19), JSON.stringify(s.jar));
if (s.popColumns.length) {
  await dropNext();
  check('make 20: a number dropped by its partner pops', (await state()).made >= 1);
}
await tap('back');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Connect the Dots (ages 3-4) ----
await openSkill('Mia', 'math-dots', 'ConnectDots');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
await sleep(300);
await t.shot(dir, 'n-dots');
s = await state();
check('dots 3-4: ten dots numbered 1 to 10', s.labels.join(',') === '1,2,3,4,5,6,7,8,9,10' && s.total === 4, s.labels.join(','));
await tap('dot:0');
await waitFor(() => window.__mathplay.state.next === 1, null, 4000);
await tap('dot:3');
await waitFor(() => window.__mathplay.state.misses === 1, null, 4000);
s = await state();
{
  const spoken = await t.spoken();
  check('dots: a dot out of order does not join, and the one to find is said', s.next === 1 && spoken.at(-1) === '2', spoken.slice(-2).join(' | '));
}
{
  // A finger slides from dot 2 to dot 3: both join.
  const [a, b] = [await t.box('dot:1'), await t.box('dot:2')];
  await t.page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await t.page.mouse.down();
  await t.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await t.page.mouse.up();
  await waitFor(() => window.__mathplay.state.next === 3, null, 4000);
  check('dots: sliding a finger from dot to dot joins them', true);
}
{
  const shown = await drawAllDots(t);
  check('dots: each finished picture is named', shown.length === 4 && shown.every((line) => /^Look what you drew! .+!$/.test(line)), shown.join(' | '));
}
await results();
s = await state();
check('dots 3-4: a point for each picture drawn without a wrong dot', s.score === 3 && s.total === 4, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Skip Count Dots (ages 7-8) ----
await openSkill('Sam', 'math-dots-skip', 'ConnectDots');
await waitFor(() => window.__mathplay.state.step === 'play', null, 8000);
s = await state();
check('dots 7-8: the first picture counts by twos', s.labels.slice(0, 3).join(',') === '2,4,6' && s.labels.length === 15, s.labels.join(','));
await tap('back');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Number Defense (ages 7-8) ----
const waveEnded = (wave) => waitFor((w) => window.__mathplay.scene !== 'NumberDefense' || window.__mathplay.state.step === 'done' || (window.__mathplay.state.step === 'build' && window.__mathplay.state.wave === w), wave, 30000);
async function buildTower(pad, tag) {
  await tap(`pad:${pad}`);
  await waitFor((p) => window.__mathplay.state.menu === p, pad, 4000);
  await tap(tag);
  await waitFor(() => window.__mathplay.state.menu === null, null, 4000);
}
await openSkill('Sam', 'math-defense', 'NumberDefense');
await waitFor(() => window.__mathplay.state.step === 'maps', null, 8000);
await sleep(300);
await t.shot(dir, 'n-defense-maps');
s = await state();
check('defense: three maps, only the first open', JSON.stringify(s.open) === '[true,false,false]', JSON.stringify(s));
await tap('map:1');
await sleep(300);
check('defense: a locked map does not open', (await state()).step === 'maps');
await tap('map:0');
await waitFor(() => window.__mathplay.state.step === 'build', null, 8000);
await sleep(300);
await t.shot(dir, 'n-defense');
s = await state();
check('defense 7-8: ×2, ×5 and ×10 towers, 6 coins, 10 hearts, the first wave all in the 2 times table', s.factors.join(',') === '2,5,10' && s.coins === 6 && s.hearts === 10 && s.towers.every((x) => x === null) && s.next.length === 6 && s.next.every((n) => n % 2 === 0), JSON.stringify(s));
await buildTower(1, 'build:2');
s = await state();
check('defense: a tower costs 3 coins', s.towers[1] === 2 && s.coins === 3, JSON.stringify(s.towers));
await tap('go');
await waitFor(() => window.__mathplay.state.step === 'wave', null, 4000);
await sleep(400);
await t.shot(dir, 'n-defense-wave');
await waveEnded(1);
s = await state();
check('defense: the ×2 tower stops the 2 times table and earns a coin for each', s.stopped === 6 && s.leaked === 0 && s.coins === 9 && s.wave === 1, JSON.stringify(s));
// Upgrade: the ×2 tower becomes a ×4 (4 coins).
await tap('pad:1');
await waitFor(() => window.__mathplay.state.menu === 1, null, 4000);
check('defense: a built tower offers the other kinds and its upgrade', JSON.stringify((await state()).options) === '[5,10,4]', JSON.stringify((await state()).options));
await tap('upgrade');
await waitFor(() => window.__mathplay.state.menu === null, null, 4000);
s = await state();
check('defense: the upgrade makes a strong ×4 tower', s.towers[1] === 4 && s.strong[1] && s.coins === 5, JSON.stringify(s));
// Wave 2 is the 5 times table, with only the ×4 tower: most get through.
await tap('go');
await waveEnded(2);
s = await state();
{
  const spoken = await t.spoken();
  const fact = spoken.find((line) => /^\d+ is 5 times \d+!$/.test(line));
  check('defense: a bug that gets through costs a heart and is said as the fact for the missing tower', s.leaked > 0 && s.hearts === 10 - s.leaked && Boolean(fact), `${s.leaked} ${s.hearts} | ${spoken.slice(-3).join(' | ')}`);
}
await buildTower(3, 'build:5');
if ((await state()).coins >= 3) await buildTower(4, 'build:2');
await tap('go');
await waitFor(() => window.__mathplay.state.step === 'wave', null, 4000);
await tap('speed');
await waitFor(() => window.__mathplay.state.fast === true, null, 4000);
check('defense: ⏩ speeds the wave up', true);
await waitFor(() => window.__mathplay.state.boss || window.__mathplay.state.step === 'done', null, 30000);
s = await state();
check('defense: the last wave ends with a boss in two tables', s.step === 'done' || [2, 5, 10].filter((f) => s.boss % f === 0).length >= 2, `${s.boss}`);
await waitFor(() => window.__mathplay.state.step === 'done', null, 30000);
s = await state();
check('defense: the round ends with stars for the hearts kept', s.roundStars === (s.hearts === 0 ? 0 : 1 + (s.hearts >= 7) + (s.hearts === 10)) && s.stars[0] === s.roundStars, JSON.stringify(s));
await results();
s = await state();
check('defense: the round scores the bugs stopped out of 24', s.total === 24 && s.score < 24, `${s.score}/${s.total}`);
await tap('map');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Times Table Defense (ages 9-10) ----
await openSkill('Ada', 'math-defense-tables', 'NumberDefense');
await waitFor(() => window.__mathplay.state.step === 'maps', null, 8000);
await tap('map:0');
await waitFor(() => window.__mathplay.state.step === 'build', null, 8000);
s = await state();
check('defense 9-10: towers for the 3, 4, 7 and 9 times tables', s.factors.join(',') === '3,4,7,9' && s.next.every((n) => n % 3 === 0 || n % 4 === 0), JSON.stringify(s));
await tap('pad:2');
await waitFor(() => window.__mathplay.state.menu === 2, null, 4000);
check('defense 9-10: the stone offers all four towers', JSON.stringify((await state()).options) === '[3,4,7,9]', '');

// ---- Skip Count Snake (ages 7-8) ----
await tap('back');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');
await openSkill('Sam', 'math-snake-skip', 'NumberSnake');
await waitFor(() => window.__mathplay.state.step === 'ready', null, 8000);
s = await state();
check('snake: ten numbers counting by 2s, 5s or 10s', [2, 5, 10].includes(s.by) && s.targets.length === 10 && Number(s.targets[9]) === s.by * 10, JSON.stringify(s.targets));
check('snake: the next number is on the board with two others', s.foods.length === 3 && s.foods.some((f) => f.value === s.next), JSON.stringify(s.foods));
await sleep(300);
await t.shot(dir, 'n-snake-ready');
await sleep(600);
check('snake: it waits for a tap before it moves', (await state()).head.x === 3);
await tap('board');
await waitFor(() => window.__mathplay.state.step === 'play', null, 4000);
// Steers toward the next number with the arrow keys: up or down to its row,
// then along it. A missed cell is just steered again; the game turns on its
// next step, so a slow machine only makes the path longer.
const firstNumber = s.next;
const keyFor = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
for (let guard = 0; guard < 400; guard++) {
  const now = await state();
  if (now.index >= 1 || now.step !== 'play') break;
  const food = now.foods.find((f) => f.value === now.next);
  const { head, dir: going } = now;
  let want = null;
  if (head.y !== food.y) want = ['left', 'right'].includes(going) ? (food.y < head.y ? 'up' : 'down') : null;
  else if (['up', 'down'].includes(going)) want = food.x < head.x ? 'left' : 'right';
  else if ((going === 'right' && food.x < head.x) || (going === 'left' && food.x > head.x)) want = head.y > 0 ? 'up' : 'down';
  // Not into a wall while going along a row or column.
  if (!want && going === 'right' && head.x === now.cols - 1) want = head.y > 0 ? 'up' : 'down';
  if (!want && going === 'left' && head.x === 0) want = head.y > 0 ? 'up' : 'down';
  if (!want && going === 'down' && head.y === now.rows - 1) want = food.x < head.x ? 'left' : 'right';
  if (!want && going === 'up' && head.y === 0) want = food.x < head.x ? 'left' : 'right';
  if (want) await t.page.keyboard.press(keyFor[want]);
  await sleep(60);
}
s = await state();
// A wrong bite first makes it one shorter (never under 2); a bump starts it again at 3.
const before = s.crashes ? 3 : Math.max(2, 3 - s.wrong);
check('snake: the next number makes it one longer', s.index >= 1 && (s.crashes > 0 || s.length === before + 1), JSON.stringify({ index: s.index, length: s.length, wrong: s.wrong, crashes: s.crashes }));
check('snake: the number eaten is said', (await t.spoken()).includes(String(firstNumber)), JSON.stringify((await t.spoken()).slice(-3)));
await sleep(200);
await t.shot(dir, 'n-snake-ate');
await tap('back');
await t.waitScene('Island');
check('snake: ← leaves the game', true);

// ---- Half Beat Runner (ages 9-10) ----
// The run's clock is real time, so the walkthrough jumps when the game says
// a jump would clear the next cactus (jumpNow).
await tap('back');
await t.waitScene('WorldMap');
await openSkill('Ada', 'math-beat-runner-halves', 'BeatRunner');
s = await state();
check('beat: three parts counting by halves, the second at night', s.parts === 3 && s.by === 1.5 && s.cacti.join() === '1.5,3,4.5,6,7.5,9' && s.shown, JSON.stringify(s));
await t.shot(dir, 'n-beat-day');
const beatState = () => waitFor(() => window.__mathplay.scene !== 'BeatRunner' || window.__mathplay.state.step !== 'run' || window.__mathplay.state.jumpNow, null, 20000);
// Runs one part: jumps over every cactus (tapping the course for the first
// one), or doesn't jump at all. Returns the state when it stops.
async function beatPart({ jumps = true, tapFirst = false } = {}) {
  await waitFor(() => window.__mathplay.state.step === 'run', null, 10000);
  for (let guard = 0; guard < 40; guard++) {
    await beatState();
    const now = await state();
    if (now.step !== 'run' || !jumps) {
      if (now.step === 'run') await waitFor(() => window.__mathplay.state.step !== 'run', null, 20000);
      return state();
    }
    if (tapFirst && guard === 0) await tap('track');
    else await t.page.keyboard.press('Space');
    await waitFor(() => !window.__mathplay.state.jumpNow || window.__mathplay.state.step !== 'run', null, 4000);
  }
  return state();
}
s = await beatPart({ tapFirst: true });
check('beat: jumping on the beat clears every cactus, counted out loud', s.step === 'between' && s.results.length === 1 && s.results[0].points === 2, JSON.stringify(s.results));
check('beat: halves are said as halves', (await t.spoken()).includes('1 and a half'), JSON.stringify((await t.spoken()).slice(-4)));
await waitFor(() => window.__mathplay.state.part === 1 && window.__mathplay.state.step === 'ready', null, 8000);
s = await state();
check('beat: the second part is at night, its cacti hidden', s.night && !s.shown, JSON.stringify(s));
await sleep(500);
await t.shot(dir, 'n-beat-night');
s = await beatPart({ jumps: false });
check('beat: no jump bumps into the first cactus', s.step === 'fallen' && s.bumps === 1, JSON.stringify(s));
await waitFor(() => window.__mathplay.state.step === 'ready', null, 8000);
s = await state();
check('beat: a bump starts the part again from its flag', s.part === 1 && s.cleared.length === 0 && !s.shown, JSON.stringify(s));
s = await beatPart({ jumps: false });
await waitFor(() => window.__mathplay.state.step === 'ready', null, 8000);
check('beat: after two bumps the night lifts', (await state()).shown && (await state()).bumps === 2);
s = await beatPart();
check('beat: the part after bumps scores 1', s.results.length === 2 && s.results[1].points === 1, JSON.stringify(s.results));
await waitFor(() => window.__mathplay.state.part === 2 && window.__mathplay.state.step === 'ready', null, 8000);
check('beat: the last part counts by 2½ at night', (await state()).by === 2.5 && (await state()).night);
s = await beatPart();
await results();
s = await state();
check('beat: the round ends at results with 5 of 6', s.score === 5 && s.total === 6, JSON.stringify({ score: s.score, total: s.total }));

// ---- Skip Count Quest (ages 7-8) ----
// The course's clock is real time, so the walkthrough runs it with the arrow
// keys, reading where the runner is.
for (let i = 0; i < 4 && !['WorldMap', 'Profiles'].includes(await t.scene()); i++) {
  await tap((await t.scene()) === 'Results' ? 'map' : 'back');
  await sleep(600);
}
await openSkill('Sam', 'math-jump-quest-skip', 'JumpQuest');
s = await state();
check('jump: four number bridges, the first counting by 2s', s.gaps.length === 4 && s.gap.before[1] - s.gap.before[0] === 2 && s.gap.choices.includes(s.gap.answer) && s.picks.length === 3, JSON.stringify(s.gap));
await t.shot(dir, 'n-jump-start');
const jq = (test, arg, ms = 15000) => waitFor(test, arg, ms);
// Hold → until the runner reaches x (or falls).
async function runTo(x) {
  await t.page.keyboard.down('ArrowRight');
  await jq((to) => window.__mathplay.state.x >= to || window.__mathplay.state.step !== 'run', x);
}
// Jump the first pit.
const pit = s.pit;
check('jump: the course starts with a pit', pit.kind === 'pit', JSON.stringify(pit));
await runTo(pit.x - 40);
await t.page.keyboard.press('Space');
await jq((end) => window.__mathplay.state.grounded && window.__mathplay.state.x > end, pit.x + pit.w);
check('jump: jumped the pit without falling', (await state()).falls === 0, JSON.stringify(await state()));
// Jump onto the platform with `value` in the first gap; returns the state
// once the runner has landed on it, or fallen.
async function jumpOnto(value) {
  const gap = (await state()).gap;
  await runTo(gap.x - 20);
  await t.page.keyboard.press('Space');
  await jq(([v]) => {
    const st = window.__mathplay.state;
    const pick = st.picks.find((p) => p.value === v);
    return st.step !== 'run' || !pick || st.x >= pick.x + pick.w / 2 - 12;
  }, [value]);
  await t.page.keyboard.up('ArrowRight');
  await jq(() => window.__mathplay.state.grounded || window.__mathplay.state.step !== 'run');
  return state();
}
const firstGap = s.gap;
const wrongValue = firstGap.choices.find((v) => v !== firstGap.answer);
s = await jumpOnto(wrongValue);
check('jump: a wrong number cracks under the runner', s.gaps[0].tries === 1 && !s.gaps[0].solved, JSON.stringify(s.gaps[0]));
await sleep(100);
await t.shot(dir, 'n-jump-crack');
await jq(() => window.__mathplay.state.step === 'fallen');
await jq(() => window.__mathplay.state.step === 'run');
s = await state();
check('jump: falling goes back to the flag before the bridge, the wrong number gone', s.falls === 1 && s.x < firstGap.x && s.picks.length === 2 && !s.picks.some((p) => p.value === wrongValue), JSON.stringify(s));
s = await jumpOnto(firstGap.answer);
await jq(() => window.__mathplay.state.gaps[0].solved);
s = await state();
check('jump: the right number mends the bridge (no point after a wrong try)', s.gaps[0].solved && s.score === 0 && s.gap.index === 1, JSON.stringify(s.gaps));
check('jump: the missing number is said', (await t.spoken()).includes(String(firstGap.answer)), JSON.stringify((await t.spoken()).slice(-3)));
await runTo(firstGap.x + 520);
await t.page.keyboard.up('ArrowRight');
await sleep(300);
await t.shot(dir, 'n-jump-mended');
// The on-screen jump button works too.
await tap('jump');
await jq(() => !window.__mathplay.state.grounded, null, 3000).then(() => check('jump: the ⬆️ button jumps', true)).catch(() => check('jump: the ⬆️ button jumps', false));

// ---- Fling Fort (ages 5-6) ----
// Aims with the game's own sums (logic/flingFort.js), then drags the sling.
await t.page.keyboard.up('ArrowRight');
for (let i = 0; i < 4 && !['WorldMap', 'Profiles'].includes(await t.scene()); i++) {
  await tap((await t.scene()) === 'Results' ? 'map' : 'back');
  await sleep(600);
}
await openSkill('Leo', 'math-fling-fort', 'FlingFort');
s = await state();
check('fling: a question and four numbers on the fort, the answer among them', s.slots.length === 4 && s.slots.includes(s.answer) && s.guide === 1, JSON.stringify(s));
await sleep(400);
await t.shot(dir, 'n-fling-start');
// Pulls the sling back and lets go; resolves with the state once judged.
async function fling(pull) {
  await waitFor(() => window.__mathplay.state.step === 'aim', null, 10000);
  await t.drag([[SLING.x, SLING.y], [SLING.x + pull.dx / 2, SLING.y + pull.dy / 2], [SLING.x + pull.dx, SLING.y + pull.dy]], 6);
  await waitFor(() => window.__mathplay.state.step !== 'fly' && window.__mathplay.state.step !== 'aim', null, 10000);
  return state();
}
const towerTop = (slot) => ({ x: TOWERS[slot].x, y: 600 - 35 - (TOWERS[slot].height - 1) * 71 });
const aimSlot = (slot) => {
  const top = towerTop(slot);
  return aimAt(top.x - 20, top.y - 10);
};
const first = s;
const wrongSlot = first.slots.findIndex((v) => v !== first.answer);
s = await fling(aimSlot(wrongSlot));
check('fling: hitting another number is wrong, and it is blank on the next try', s.result === 'wrong' && s.tries === 1 && s.slots[wrongSlot] === null, JSON.stringify(s));
await sleep(300);
await t.shot(dir, 'n-fling-wrong');
s = await fling({ dx: -60, dy: 10 });
check('fling: a weak pull falls short and says so', s.result === 'short' && s.misses === 1, JSON.stringify(s));
s = await fling(aimSlot(first.slots.indexOf(first.answer)));
check('fling: the answer bursts off the fort (no point after a wrong try)', s.result === 'right' && s.score === 0, JSON.stringify(s));
check('fling: the sum is explained', (await t.spoken()).some((line) => line.includes(String(first.answer))), JSON.stringify((await t.spoken()).slice(-3)));
await waitFor(() => window.__mathplay.state.index === 1 && window.__mathplay.state.step === 'aim', null, 10000);
s = await state();
s = await fling(aimSlot(s.slots.indexOf(s.answer)));
check('fling: right first time scores', s.result === 'right' && s.score === 1, JSON.stringify(s));
await sleep(150);
await t.shot(dir, 'n-fling-right');
// ← leaves the game (Phaser tears the physics world down first).
await tap('back');
await waitFor(() => window.__mathplay.scene !== 'FlingFort', null, 8000).catch(() => {});
check('fling: ← leaves the game', (await t.scene()) !== 'FlingFort', await t.scene());

process.exit(await t.finish());
