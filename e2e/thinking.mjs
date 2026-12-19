// Walkthrough: the island games that aren't quizzes or writing: Bunny Pop,
// Freeze Zoo, Robo Path (and Robot Loops), Push & Roll, Feelings Friends,
// Crate Push (follow the hint, take a push back, finish the round), Rule
// Blocks (build a sentence, take it apart, finish the round).
// Runs at normal speed: the go/no-go games are timed.
//   node e2e/thinking.mjs <screenshotDir> <width> <height> <label>
import { PASSED, open, seedPlayers, sleep } from './helpers.mjs';

const [dir, width, height, label] = [process.argv[2] || '.', Number(process.argv[3] || 844), Number(process.argv[4] || 390), process.argv[5] || 'phone'];
const t = await open({ width, height, label });
const { check, state, waitFor, tap } = t;
const results = () => waitFor(() => window.__mathplay.scene === 'Results' && window.__mathplay.state.step === 'results', null, 15000);

await seedPlayers(t, [{ name: 'Leo', age: 6, avatar: '🐯' }], { Leo: { 'sci-push-pull': PASSED, 'sel-situations': PASSED } });
await t.waitScene('Profiles');
await tap('player:Leo');
await t.waitScene('WorldMap');

async function openSkill(island, skill, band) {
  await tap(`island:${island}`);
  await t.waitScene('Island');
  if (band) {
    await tap(`band:${band}`);
    await waitFor((b) => window.__mathplay.state.band === b, band);
  }
  await sleep(200);
  const status = (await state()).skills.find((x) => x.id === skill).status;
  check(`${skill} is open on its island`, status === 'ready', status);
  await tap(`skill:${skill}`);
}
async function toMap() {
  await tap('map');
  await t.waitScene('Island');
  await tap('back');
  await t.waitScene('WorldMap');
}

// ---- Bunny Pop: one oops, one missed bunny ----
await openSkill('logic', 'logic-bunny-pop', 'sprouts');
await t.waitScene('BunnyPop');
await sleep(300);
await t.shot(dir, 't1-bunny-rules');
await tap('go');
let s = await state();
let oops = false;
let missed = false;
for (let i = 0; i < s.total; i++) {
  await waitFor((n) => window.__mathplay.state.index === n && window.__mathplay.state.up, i, 6000);
  s = await state();
  if (i === 0) await t.shot(dir, 't2-bunny-pop');
  if (s.target && missed) await tap(`hole:${s.hole}`);
  else if (s.target) missed = true;
  else if (!oops) {
    oops = true;
    await tap(`hole:${s.hole}`);
    check('bunny: tapping another animal is an oops', (await t.spoken()).at(-1).startsWith("That's the"));
  }
  await waitFor(() => !window.__mathplay.state.up || window.__mathplay.scene !== 'BunnyPop', null, 6000);
}
await results();
s = await state();
check('bunny: 14 of 16 (one oops, one missed)', s.score === 14 && s.total === 16, `${s.score}/${s.total}`);
await toMap();

// ---- Freeze Zoo: one wrong tap; the rules switch halfway ----
await openSkill('logic', 'logic-freeze-zoo');
await t.waitScene('FreezeZoo');
await sleep(300);
await t.shot(dir, 't3-freeze-rules');
await tap('go');
let wrong = false;
for (let i = 0; i < 24; i++) {
  if (i === 12) {
    await waitFor(() => window.__mathplay.state.step === 'rules' && window.__mathplay.state.part === 2, null, 6000);
    check('freeze: the rule switches halfway', (await t.spoken()).at(-1).startsWith('Switch!'));
    await tap('go');
  }
  await waitFor((n) => window.__mathplay.state.index === n && window.__mathplay.state.visible, i, 6000);
  s = await state();
  if (s.target) await tap('stage');
  else if (!wrong) {
    wrong = true;
    await tap('stage');
  }
  await waitFor(() => !window.__mathplay.state.visible || window.__mathplay.scene !== 'FreezeZoo', null, 6000);
}
await results();
s = await state();
check('freeze: 23 of 24 (one wrong tap)', s.score === 23 && s.total === 24, `${s.score}/${s.total}`);
await toMap();

// ---- Robo Path: one short run on the first puzzle, then right ----
// It climbs a level after each first-run win: 1, 1, 2, 3, 4 (stars), 5.
await openSkill('logic', 'logic-robo-path');
await t.waitScene('RoboPath');
const stages = [];
for (let i = 0; i < 6; i++) {
  await waitFor((n) => window.__mathplay.state.step === 'edit' && window.__mathplay.state.index === n, i, 8000);
  s = await state();
  stages.push(s.stage);
  if (s.puzzle.stars.length && !(await t.mp(() => window.__shotStars))) {
    await t.mp(() => (window.__shotStars = true));
    check('robo: from level 4 there are stars to collect', s.stage >= 4 && s.puzzle.stars.length >= 1, JSON.stringify({ stage: s.stage, stars: s.puzzle.stars }));
    check('robo: a star level says to collect them', (await t.spoken()).at(-1).startsWith('Collect every star'), (await t.spoken()).at(-1));
    await t.shot(dir, 't4b-robo-stars');
  }
  const moves = s.puzzle.solution.flatMap(({ dir: d, times }) => Array(times).fill(d));
  if (i === 0) {
    for (const move of moves.slice(0, -1)) await tap(`arrow:${move}`);
    await t.shot(dir, 't4-robo-program');
    await tap('run');
    await waitFor(() => window.__mathplay.state.step === 'failed', null, 8000);
    check('robo: stopping short fails the run', (await t.spoken()).at(-1).startsWith('The robot stopped'));
    await tap('try-again');
    await tap(`arrow:${moves.at(-1)}`);
  } else {
    for (const move of moves) await tap(`arrow:${move}`);
  }
  check(`robo ${i + 1}: program built`, (await state()).blocks.length === moves.length);
  await tap('run');
  await waitFor(() => window.__mathplay.state.step === 'goal', null, 8000);
  if (i === 1) check('robo: a first-run win levels up', (await t.spoken()).at(-1).includes('Level up!'), (await t.spoken()).at(-1));
}
await results();
s = await state();
check('robo: 5 of 6 (one failed run)', s.score === 5 && s.total === 6, `${s.score}/${s.total}`);
check('robo: levels climb after first-run wins', stages.join() === '1,1,2,3,4,5', stages.join());
const saved = await t.mp(() => JSON.parse(localStorage.getItem('mathplay2:profiles'))[0].roboLevel);
check("robo: the player's level is saved for next time", saved === 6, String(saved));
await toMap();

// ---- Robot Loops: repeat blocks, limited ----
await openSkill('logic', 'logic-loops', 'builders');
await t.waitScene('RoboPath');
await waitFor(() => window.__mathplay.state.step === 'edit');
s = await state();
check('loops: blocks are limited to the straight runs', s.puzzle.loops && s.puzzle.blockLimit === s.puzzle.solution.length);
for (const { dir: d, times } of s.puzzle.solution) {
  await tap(`arrow:${d}`);
  if (times > 1) await tap(`times:${times}`);
}
await t.shot(dir, 't5-loops');
await tap('run');
await waitFor(() => window.__mathplay.state.step === 'goal', null, 8000);
check('loops: the looped program reaches the cookie', (await state()).score === 1);
await tap('back');
await t.waitScene('Island');
await tap('back');
await t.waitScene('WorldMap');

// ---- Push & Roll: one too soft, then aim for the target ----
await openSkill('science', 'sci-push-roll');
await t.waitScene('PushRoll');
const shots = [];
for (let i = 0; i < 8; i++) {
  await waitFor((n) => window.__mathplay.state.step === 'aim' && window.__mathplay.state.shot === n, i, 8000);
  s = await state();
  const hold = i === 0 ? 80 : (s.zone.start + s.zone.width / 2) * s.fullPowerMs;
  const push = await t.box('push');
  await t.page.mouse.move(push.x + push.width / 2, push.y + push.height / 2);
  await t.page.mouse.down();
  await sleep(hold);
  if (i === 1) await t.shot(dir, 't6-push');
  await t.page.mouse.up();
  await waitFor(() => window.__mathplay.state.step === 'result', null, 8000);
  shots.push((await state()).result);
}
check('push: a short hold is too soft', shots[0] === 'tooSoft', shots[0]);
check('push: holding to the target hits it', shots.slice(1).filter((r) => r === 'hit').length >= 6, shots.join(','));
await results();
s = await state();
check('push: hits recorded', s.score === shots.filter((r) => r === 'hit').length && s.total === 8, `${s.score}/${s.total}`);
await toMap();

// ---- Feelings Friends: one wrong feeling ----
await openSkill('sel', 'sel-feelings-friends');
await t.waitScene('FeelingsFriends');
for (let i = 0; i < 4; i++) {
  await waitFor((n) => window.__mathplay.state.step === 'feeling' && window.__mathplay.state.index === n, i, 8000);
  s = await state();
  if (i === 0) {
    await sleep(300);
    await t.shot(dir, 't7-feelings');
    const box = await t.box(`choice:${s.answer}`);
    check('feelings: three faces to choose from', Boolean(box));
    const others = ['happy', 'sad', 'angry', 'scared', 'surprised', 'sleepy'].filter((f) => f !== s.answer);
    for (const other of others) {
      if (await t.box(`choice:${other}`)) {
        await tap(`choice:${other}`);
        break;
      }
    }
    check('feelings: a wrong face explains the story', (await t.spoken()).at(-1).includes('Look at the story again'));
  } else {
    await tap(`choice:${s.answer}`);
  }
  await waitFor((n) => window.__mathplay.state.step === 'help' && window.__mathplay.state.index === n, i, 8000);
  s = await state();
  if (i === 0) await t.shot(dir, 't8-help');
  await tap(`choice:${s.answer}`);
}
await results();
s = await state();
check('feelings: 7 of 8 (one wrong face)', s.score === 7 && s.total === 8, `${s.score}/${s.total}`);
await toMap();

// ---- Crate Push (ages 7-8): push numbered crates onto marks that add up ----
await openSkill('logic', 'logic-crates', 'builders');
await t.waitScene('CratePush');
await waitFor(() => window.__mathplay.state.step === 'play' && window.__mathplay.state.tap, null, 8000);
s = await state();
check('crates: 3 puzzles, each colour has a target', s.puzzles === 3 && s.groups.length >= 1 && s.groups.every((g) => g.target >= 7), JSON.stringify(s.groups));
check('crates: there is a spare crate to choose from', s.crates.length > s.groups.reduce((n, g) => n + g.on.length, 0));

// One tap along the hint: walk to where it says, or push the crate there.
async function followHint() {
  const now = await state();
  const { tap: next, pushes, puzzle } = now;
  await tap(`cell:${next.x}:${next.y}`);
  if (next.push) await waitFor(([p, n]) => window.__mathplay.state.pushes > p || window.__mathplay.state.puzzle !== n || window.__mathplay.state.step !== 'play', [pushes, puzzle], 4000);
  else await waitFor(({ x, y }) => window.__mathplay.state.player.x === x && window.__mathplay.state.player.y === y, next, 6000);
}
async function waitForHint() {
  await waitFor(() => window.__mathplay.scene !== 'CratePush' || (window.__mathplay.state.step === 'play' && window.__mathplay.state.tap) || window.__mathplay.state.step === 'done', null, 8000);
}

// The first push, then take it back.
while ((await state()).pushes === 0) {
  await followHint();
  await waitForHint();
}
const pushed = await state();
await tap('undo');
await waitFor(() => window.__mathplay.state.undo === 0 && window.__mathplay.state.pushes === 1, null, 4000);
s = await state();
check('crates: undo puts the crate back', JSON.stringify(s.crates) !== JSON.stringify(pushed.crates), JSON.stringify(s.crates));

let shot = false;
for (let i = 0; i < 300; i++) {
  await waitForHint();
  if ((await t.scene()) !== 'CratePush' || (await state()).step === 'done') break;
  await followHint();
  if (!shot && (await state()).groups.some((g) => g.on.some((v) => v !== null))) {
    await t.shot(dir, 't9-crates');
    shot = true;
  }
}
await results();
s = await state();
check('crates: three puzzles solved, 6 of 6', s.score === 6 && s.total === 6, `${s.score}/${s.total}`);
await toMap();

// ---- Rule Blocks (ages 9-10): push word blocks into sentences ----
await openSkill('logic', 'logic-rule-blocks', 'masters');
await t.waitScene('RuleBlocks');
const rulesHint = () => waitFor(() => window.__mathplay.scene !== 'RuleBlocks' || (window.__mathplay.state.step === 'play' && window.__mathplay.state.tap) || window.__mathplay.state.step === 'done', null, 8000);
await rulesHint();
s = await state();
check('rules: 3 puzzles, no sentence on the board yet', s.puzzles === 3 && s.rules.length === 0 && s.blocks.some((b) => b.kind === 'word'), JSON.stringify(s.rules));

// One tap along the hint: walk to where it says, or push the block there.
async function followRule() {
  const { tap: next, pushes, puzzle } = await state();
  await tap(`cell:${next.x}:${next.y}`);
  if (next.push) await waitFor(([p, n]) => window.__mathplay.state.pushes > p || window.__mathplay.state.puzzle !== n || window.__mathplay.state.step !== 'play', [pushes, puzzle], 4000);
  else await waitFor(({ x, y }) => window.__mathplay.state.player.x === x && window.__mathplay.state.player.y === y || window.__mathplay.state.step !== 'play', next, 8000);
}

// Up to the first sentence; it is read out, and undo takes it apart.
while ((await state()).rules.length === 0) {
  await followRule();
  await rulesHint();
}
s = await state();
check('rules: a pushed word makes a sentence, and it is read out', s.rules.length === 1 && (await t.spoken()).some((line) => / is (light|goal)\./.test(line)), `${s.rules} / ${(await t.spoken()).at(-1)}`);
await sleep(400);
await t.shot(dir, 't10-rules');
await tap('undo');
await waitFor(() => window.__mathplay.state.rules.length === 0, null, 4000);
check('rules: undo takes the sentence apart', (await state()).rules.length === 0);

for (let i = 0; i < 300; i++) {
  await rulesHint();
  if ((await t.scene()) !== 'RuleBlocks' || (await state()).step === 'done') break;
  if ((await state()).step !== 'play') continue;
  await followRule();
}
await results();
s = await state();
check('rules: three puzzles solved, 6 of 6', s.score === 6 && s.total === 6, `${s.score}/${s.total}`);
process.exit(await t.finish());
