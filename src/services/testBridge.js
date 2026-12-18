// A window hook for browser tests (Playwright can't read text drawn on a
// canvas). Scenes report what they show, and tag the objects a test needs to
// tap or drag; `window.__mathplay` then answers:
//   scene            the active scene's key
//   state            what that scene reports (its step, the question, ...)
//   spoken           every line read aloud
//   voice            each sentence and how it was voiced: { text, source:
//                    'recording' | 'device' }
//   box(name)        a tagged object's box in page pixels { x, y, width, height }
//   names()          all tagged names in the active scene
//   toPage(x, y)     a point in game coordinates -> page pixels
//   clock()          the game loop's frame rate, focus and time
//   taps             the last presses the game saw, with what was under them
export const bridge = {
  game: null,
  scene: null,
  state: {},
  spoken: [],
  voice: [],
  taps: [],
  tags: new Map(),
};

function toPage(x, y) {
  const { game } = bridge;
  const scene = bridge.scene && game.scene.getScene(bridge.scene);
  const camera = scene.cameras.main;
  const rect = game.canvas.getBoundingClientRect();
  const scale = rect.width / game.scale.width;
  return { x: rect.left + (x - camera.worldView.x) * scale, y: rect.top + (y - camera.worldView.y) * scale };
}

export function installBridge(game) {
  bridge.game = game;
  window.__mathplay = {
    get scene() {
      return bridge.scene;
    },
    get state() {
      return bridge.state;
    },
    spoken: bridge.spoken,
    voice: bridge.voice,
    taps: bridge.taps,
    names: () => [...bridge.tags.keys()],
    // How the game clock is doing: frames per second, focus, and its time.
    clock: () => ({ fps: Math.round(game.loop.actualFps), focus: game.loop.inFocus, time: Math.round(game.loop.time), now: Math.round(performance.now()) }),
    toPage,
    box(name) {
      const object = bridge.tags.get(name);
      if (!object || !object.active) return null;
      const bounds = object.getBounds();
      const topLeft = toPage(bounds.x, bounds.y);
      const bottomRight = toPage(bounds.right, bounds.bottom);
      return { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y };
    },
  };
}

// Called by BaseScene when a scene starts.
export function reportScene(key) {
  bridge.scene = key;
  bridge.state = {};
  bridge.tags.clear();
}

export function reportState(patch) {
  bridge.state = { ...bridge.state, ...patch };
}

export function tag(name, object) {
  bridge.tags.set(name, object);
  return object;
}

// Browser tests can shorten every quiz round with ?questions=N in the
// address (the quiz walkthrough plays every skill, so it uses 5). Undefined
// otherwise, so the round keeps its normal length.
export function testQuestionCount() {
  if (typeof location === 'undefined') return undefined;
  const count = Number(new URLSearchParams(location.search).get('questions'));
  return count > 0 ? count : undefined;
}

// Each press and release the game sees, with the tagged objects under it
// (the last 12), so a walkthrough that gets stuck can show where a tap went.
export function reportTap(pointer, over) {
  const names = [...bridge.tags].filter(([, object]) => over.includes(object) || over.includes(object.box)).map(([name]) => name);
  bridge.taps.push({ type: pointer.isDown ? 'down' : 'up', x: Math.round(pointer.worldX), y: Math.round(pointer.worldY), over: over.length, names, at: Math.round(performance.now()) });
  if (bridge.taps.length > 12) bridge.taps.shift();
}
