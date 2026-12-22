// "Open every game", a switch in the grown-ups' Settings: while it is on,
// every island stop is open whatever has been passed before it, and Fun
// Break games need no ticket. One switch for the whole device, kept in the
// browser; off at first. No Phaser, so `npm test` covers it.
const STORE_KEY = 'mathplay2:open-all';

const state = { on: false };

function load() {
  try {
    state.on = globalThis.localStorage?.getItem(STORE_KEY) === 'on';
  } catch (e) {
    // No storage (private window): it starts off.
  }
}

export function isOpenAll() {
  return state.on;
}

export function setOpenAll(on) {
  state.on = Boolean(on);
  try {
    if (state.on) globalThis.localStorage?.setItem(STORE_KEY, 'on');
    else globalThis.localStorage?.removeItem(STORE_KEY);
  } catch (e) {
    // Kept for this visit only.
  }
}

load();
