// Shared pieces for the browser walkthroughs: a Playwright page with fake
// device voices (every utterance is recorded), PASS/FAIL checks, and taps and
// drags through the window.__mathplay test hook (src/services/testBridge.js).
import { chromium } from 'playwright';

export const URL = process.env.URL || 'http://localhost:8765/KidsMathApp/';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// How the walkthroughs start Chromium. GPU mode (the default on your own
// PC, and on the self-hosted PC runner) uses the full Chromium in its new
// headless mode, which draws with the graphics card (Direct3D 11 on
// Windows). On GitHub's own machines, which have no graphics card, the
// default is Playwright's headless shell, where the CPU draws WebGL
// (SwiftShader). E2E_GPU=0 forces that anywhere; E2E_GPU=1 forces GPU mode;
// E2E_GPU=headed opens real windows (always on the graphics card, but needs
// a logged-in desktop: on Windows, start the runner with run.cmd, not as a
// service). CHROMIUM=path uses that browser instead.
const githubHosted = process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT !== 'self-hosted';
const gpuSetting = process.env.E2E_GPU || (githubHosted ? '0' : '1');
export const GPU = ['1', 'headed'].includes(gpuSetting) ? gpuSetting : null;
export function launchOptions() {
  const options = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
  if (GPU) {
    if (!options.executablePath) options.channel = 'chromium';
    if (GPU === 'headed') options.headless = false;
    // On a PC with two GPUs (e.g. Intel on the CPU and an NVIDIA card),
    // ask for the faster one.
    options.args = ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : [])];
  }
  return options;
}

// The screen's pixel density. The game draws at this resolution (main.js),
// so E2E_SCALE=1 draws a quarter of the pixels; taps are in CSS pixels and
// land in the same places.
export const SCALE = Number(process.env.E2E_SCALE) || 2;

// Which GPU (or software renderer) Chromium draws WebGL with, and how it
// was started.
export async function renderer() {
  const how = process.env.E2E_GPU ? `E2E_GPU=${JSON.stringify(process.env.E2E_GPU)}` : githubHosted ? "GitHub's machine" : 'default';
  const mode = GPU ? `GPU mode ${GPU === 'headed' ? 'headed (windows)' : 'on (headless)'} (${how})` : `GPU mode off (${how})`;
  const browser = await chromium.launch(launchOptions());
  try {
    const page = await browser.newPage();
    const name = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl');
      if (!gl) return 'no WebGL';
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    });
    const software = /SwiftShader|Basic Render|llvmpipe|no WebGL/i.test(name) ? ' (software: the CPU draws)' : '';
    return `${name}${software}; ${mode}, ${GPU ? 'Chromium' : 'headless shell'} ${browser.version()}`;
  } finally {
    await browser.close();
  }
}

export async function open({ width, height, label }) {
  const checks = [];
  const errors = [];
  const browser = await chromium.launch(launchOptions());
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SCALE, hasTouch: true, isMobile: width < 1000 });
  await context.addInitScript(() => {
    const fake = [
      { name: 'Fred', lang: 'en-US', voiceURI: 'fred', default: true, localService: true },
      { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US', voiceURI: 'aria-natural', default: false, localService: false },
    ];
    window.__utter = [];
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    const synth = window.speechSynthesis;
    synth.getVoices = () => fake;
    // Each utterance "finishes" right away, like a very fast voice.
    synth.speak = (u) => {
      window.__utter.push({ text: u.text, voice: u.voice ? u.voice.voiceURI : null, lang: u.lang });
      setTimeout(() => u.onend && u.onend(), 0);
    };
    synth.cancel = () => {};
    // The last mouse presses the page got (shown when a wait runs out).
    window.__mouse = [];
    ['mousedown', 'mouseup'].forEach((type) =>
      window.addEventListener(type, (e) => {
        window.__mouse.push({ type, x: e.clientX, y: e.clientY, on: e.target && e.target.tagName, at: Math.round(performance.now()) });
        if (window.__mouse.length > 12) window.__mouse.shift();
      }, true)
    );
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console ' + m.text());
  });

  const mp = (fn, arg) => page.evaluate(fn, arg);
  const t = {
    page,
    browser,
    errors,
    checks,
    mp,
    check(name, ok, extra = '') {
      const line = `${ok ? 'PASS' : 'FAIL'} [${label}] ${name} ${extra}`;
      checks.push(line);
      console.log(line);
    },
    state: () => mp(() => window.__mathplay.state),
    scene: () => mp(() => window.__mathplay && window.__mathplay.scene),
    spoken: () => mp(() => window.__mathplay.spoken.slice()),
    // On a timeout, says what the game was doing, so a flaky failure can be
    // understood from the log alone.
    async waitFor(fn, arg, timeout = 8000) {
      try {
        return await page.waitForFunction(fn, arg, { timeout });
      } catch (e) {
        const seen = await page
          .evaluate(() => ({ scene: window.__mathplay && window.__mathplay.scene, state: window.__mathplay && window.__mathplay.state, spoken: window.__mathplay && window.__mathplay.spoken.slice(-4), clock: window.__mathplay && window.__mathplay.clock && window.__mathplay.clock(), taps: window.__mathplay && window.__mathplay.taps, mouse: window.__mouse }))
          .catch(() => null);
        console.log(`STUCK [${label}] waiting for ${String(fn).slice(0, 160)} (${JSON.stringify(arg)})\n  game: ${JSON.stringify(seen).slice(0, 5000)}\n  errors: ${JSON.stringify(errors.slice(-5))}`);
        throw e;
      }
    },
    waitScene: (key, timeout = 8000) => page.waitForFunction((k) => window.__mathplay && window.__mathplay.scene === k, key, { timeout }),
    box: (name) => mp((n) => window.__mathplay.box(n), name),
    async tap(name) {
      // A stop on another page of a long island path: turn to its page first.
      if (name.startsWith('skill:') && !(await t.box(name)) && (await t.scene()) === 'Island') {
        const stop = ((await t.state()).skills || []).find((s) => s.id === name.slice(6));
        if (stop && stop.page !== undefined) {
          await t.tap(`island:page:${stop.page}`);
          await t.waitFor((p) => window.__mathplay.scene === 'Island' && window.__mathplay.state.page === p, stop.page);
          await sleep(150);
        }
      }
      // Waits (up to about half a second) until the target stops moving, so a
      // button on a dialog that is still springing open is tapped where it ends up.
      let box = await t.box(name);
      for (let i = 0; i < 12 && box; i++) {
        await sleep(40);
        const next = await t.box(name);
        const still = next && ['x', 'y', 'width', 'height'].every((k) => Math.abs(next[k] - box[k]) < 0.5);
        box = next;
        if (still) break;
      }
      if (!box) throw new Error(`nothing tagged "${name}" in ${await t.scene()}`);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await sleep(80);
    },
    async drag(points, steps = 4) {
      const onPage = await mp((pts) => pts.map(([x, y]) => window.__mathplay.toPage(x, y)), points);
      await page.mouse.move(onPage[0].x, onPage[0].y);
      await page.mouse.down();
      for (const p of onPage.slice(1)) await page.mouse.move(p.x, p.y, { steps });
      await page.mouse.up();
      await sleep(120);
    },
    // At CSS size (half the pixels of the 2x screen): quicker to save, and
    // still clear enough to look over.
    shot: (dir, name) => page.screenshot({ path: `${dir}/${label}-${name}.png`, scale: 'css' }),
    async finish() {
      // VOICE_DUMP=<file>: every sentence read aloud and whether a recording
      // or the device voice said it, for checking the recordings.
      if (process.env.VOICE_DUMP) {
        const voice = await mp(() => window.__mathplay.voice.slice()).catch(() => []);
        (await import('fs')).appendFileSync(process.env.VOICE_DUMP, voice.map((entry) => JSON.stringify(entry)).join('\n') + '\n');
      }
      // Every recording was downloaded before the scene that said it opened
      // (services/voicePreload.js), never fetched while the child waited.
      // A recording a preload asked for that was still on its way (a busy
      // machine, past the scene's wait cap) is slow, not missing: only one no
      // preload asked for fails.
      const late = await mp(() => window.__mathplay.voice.filter((v) => v.source === 'recording' && !v.ready && !v.asked).map((v) => v.text)).catch(() => []);
      t.check('every recording was asked for before it was needed', late.length === 0, [...new Set(late)].slice(0, 8).join(' | '));
      t.check('no page errors', errors.length === 0, errors.join(' | '));
      await browser.close();
      return checks.some((c) => c.startsWith('FAIL')) ? 1 : 0;
    },
  };
  return t;
}

// Puts players in storage before the app starts: [{ name, age, avatar, narration }].
// `query` is added to the address, e.g. '?fast' to run timers 8x faster.
export async function seedPlayers(t, players, progress = {}, query = '') {
  await t.page.goto(URL);
  await t.mp(
    ({ players, progress }) => {
      localStorage.clear();
      const list = players.map((p, i) => ({ id: `p${i}`, createdAt: i, narration: true, ...p }));
      localStorage.setItem('mathplay2:profiles', JSON.stringify(list));
      list.forEach((p) => progress[p.name] && localStorage.setItem(`mathplay2:progress:${p.id}`, JSON.stringify(progress[p.name])));
    },
    { players, progress }
  );
  await t.page.goto(URL + query);
}

// A passed record (as the game saves it) for seeding progress.
export const PASSED = { attempts: 10, correct: 10, bestScore: 10, passedDays: ['2026-10-16'], box: 1, lastPlayed: '2026-10-16', dueDate: '2099-01-01' };

// Taps `ids` in order, keeping the ones already in place (`done`) when they
// are the start of `ids`; otherwise taps `clear` (which takes everything
// back) first and starts over.
async function tapRest(t, ids, done, name, clear, key) {
  const same = done.every((id, i) => ids[i] === id);
  if (!same) {
    await t.tap(clear);
    await t.waitFor((k) => (window.__mathplay.state[k] || []).length === 0, key, 4000);
  }
  for (const id of ids.slice(same ? done.length : 0)) await t.tap(name(id));
}

// Answers the current quiz question through the test hook: right, or wrong
// on purpose. Works for every answer type. Safe to call again on the same
// question (a retry when a tap went missing): tiles and story panels already
// in place are kept, and only the rest are tapped. If what is in place
// doesn't match, it is taken back first.
export async function answerQuestion(t, { wrong = false } = {}) {
  const s = await t.state();
  if (s.type === 'numberLine') {
    const { left, right, y, min, max } = s.line;
    const target = wrong ? (s.answer - min > (max - min) / 2 ? min : max) : s.answer;
    // A tap right on the end of the line can miss it: aim a third of a step
    // inside (it still lands on the same number).
    const inward = target === min ? 0.3 : target === max ? -0.3 : 0;
    const x = left + ((target + inward - min) / (max - min)) * (right - left);
    const p = await t.mp(([x, y]) => window.__mathplay.toPage(x, y), [x, y]);
    await t.page.mouse.click(p.x, p.y);
  } else if (s.type === 'build') {
    const used = new Set();
    const wanted = wrong ? [...s.parts].reverse() : s.parts;
    const ids = wanted.map((part) => {
      const tile = s.tiles.find((tl) => tl.text === part && !used.has(tl.id));
      used.add(tile.id);
      return tile.id;
    });
    // A palindrome reversed is still right: swap in a distractor tile.
    if (wrong && wanted.join('') === s.parts.join('')) ids[0] = s.tiles.find((tl) => !ids.includes(tl.id)).id;
    await tapRest(t, ids, s.placed || [], (id) => `tile:${id}`, 'slot:0', 'placed');
  } else if (s.type === 'order') {
    const order = wrong ? [...s.answer].reverse() : s.answer;
    await tapRest(t, order, s.storyOrder || [], (id) => `story:${id}`, `story:${(s.storyOrder || [])[0]}`, 'storyOrder');
  } else {
    await t.tap(`choice:${wrong ? s.choices.find((c) => c !== s.answer) : s.answer}`);
  }
}

// Connect the Dots: taps the dots of every picture left in order, until
// Results. Returns the lines said as each picture appeared.
export async function drawAllDots(t) {
  const shown = [];
  for (let guard = 0; guard < 12 && (await t.scene()) === 'ConnectDots'; guard++) {
    await t.waitFor(() => window.__mathplay.scene !== 'ConnectDots' || window.__mathplay.state.step === 'play', null, 8000);
    if ((await t.scene()) !== 'ConnectDots') break;
    const { index, labels, next } = await t.state();
    for (let i = next; i < labels.length; i++) {
      await t.tap(`dot:${i}`);
      await t.waitFor((n) => window.__mathplay.state.next >= n || window.__mathplay.state.step === 'drawn', i + 1, 4000);
    }
    await t.waitFor((n) => window.__mathplay.scene !== 'ConnectDots' || window.__mathplay.state.index !== n, index, 8000);
    shown.push((await t.spoken()).slice(-1)[0]);
  }
  return shown;
}
