// Keeps the sound effects (clicks, the cheer) working on phones and tablets.
//
// Effects play through Phaser's Web Audio; the narrator through audio
// elements (services/speech.js). Phones only let Web Audio start during a
// tap, and pause it again on their own (screen lock, another app, other
// sound). Phaser tries to start it once, on the first touch, and then stops
// listening: if that one try was refused (an iPhone refuses touchstart) or the
// phone paused it later, the effects stayed silent until the browser was
// restarted, while the narrator still spoke. So every tap or key wakes it
// again when it isn't running.
//
// iOS 17+: the page plays as media, so the effects follow the same rules as
// the narrator (Web Audio was muted by the silent switch, audio elements not).
export function installSoundWake(game) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch (e) {
    // Older browsers.
  }
  const wake = () => {
    const sound = game.sound;
    const context = sound && sound.context;
    if (!context || context.state === 'running' || context.state === 'closed') return;
    context
      .resume()
      .then(() => {
        // Phaser clears its own "locked" flag on its next frame, so its
        // focus handling can resume the sound again later.
        if (context.state === 'running') sound.unlocked = true;
      })
      .catch(() => {});
  };
  // Events that count as a tap for the browser's sound rules.
  ['pointerdown', 'pointerup', 'touchend', 'keydown'].forEach((type) => window.addEventListener(type, wake, true));
}

// The effects' sound state, for the DEV panel: 'running', 'suspended',
// 'interrupted' (iOS), 'closed', or 'none' (no Web Audio).
export function soundState(game) {
  const context = game.sound && game.sound.context;
  return context ? context.state : 'none';
}
