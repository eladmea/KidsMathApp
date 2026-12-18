// Read-aloud for the whole game.
//
// - Speaks sentence by sentence. A sentence with a recording
//   (services/voiceClips.js: src/voice/<language>/<clip id>.mp3) plays the
//   recording; any other sentence uses the device's free voices (Web Speech
//   API), so recordings can replace the device voice a few at a time.
// - Speaks the current language (its _meta.json "speech" code) and picks the
//   most natural device voice for it (logic/voices.js), or a grown-up's choice.
// - If a device voice fails (e.g. an online voice with no connection),
//   retries once with the best on-device voice and remembers the failure.
// - iOS Safari only allows sound after a user gesture: the first tap unlocks
//   speech and recordings, then replays whatever was asked before.
// - Recordings are downloaded whole before they play (one that starts while
//   still downloading stutters the first time it is heard), all the
//   sentences of a line at once, and kept for next time. preload(text) fetches
//   a line that is about to be said (the next question); preloadClips(urls)
//   a whole scene's before it opens (services/voicePreload.js).
// - Stops talking when the tab is hidden.
import { fallbackVoice, isOnlineVoice, pickBestVoice, rankVoices, splitSentences } from '../logic/voices';
import { getLanguage, languageInfo, onLanguageChange } from '../i18n/index';
import { clipUrl } from './voiceClips';
import { loadVoiceChoice, saveVoiceChoice } from './storage';
import { bridge } from './testBridge';

// A slightly slower pace for young listeners, at the voice's natural pitch.
export const RATE = 0.9;
export const PITCH = 1.0;
// Some browsers never report their voices; don't wait forever.
const VOICES_TIMEOUT_MS = 2500;

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
const isIOS =
  typeof navigator !== 'undefined' &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

const state = {
  voices: [],
  native: new Map(),
  voiceId: null,
  choice: null,
  failedVoiceIds: [],
  unlocked: !isIOS,
  pendingText: null,
  token: 0,
  speaking: false,
  // Read prompts aloud? Each child has their own setting (on by default for
  // pre-readers); a 🔊 tap always speaks.
  narration: true,
};
let readyPromise = null;
// One audio element for every recording (iOS unlocks an element, not a page).
// Two players take turns: while one says a sentence, the other already holds
// the next sentence's recording, so the next one starts the moment the first
// ends. With one player, an iPhone paused between the sentences of a line
// ("היי! בחרו אי לשחק בו.") while it loaded the next file.
const players = [];

const speechLanguage = () => languageInfo().speech;

function isOnline() {
  return navigator.onLine !== false;
}

function context() {
  return { online: isOnline(), language: speechLanguage() };
}

// SpeechSynthesisVoice -> the shape logic/voices.js ranks.
function toVoice(voice) {
  return { identifier: voice.voiceURI, name: voice.name, language: voice.lang, localService: voice.localService };
}

function readVoices() {
  const list = synth ? synth.getVoices() : [];
  state.native = new Map(list.map((voice) => [voice.voiceURI, voice]));
  return list.map(toVoice);
}

// Voices often arrive a moment after the page loads.
function waitForVoices() {
  return new Promise((resolve) => {
    const now = readVoices();
    if (now.length || !synth) return resolve(now);
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener('voiceschanged', done);
      resolve(readVoices());
    };
    const timer = setTimeout(done, VOICES_TIMEOUT_MS);
    synth.addEventListener('voiceschanged', done);
  });
}

function chooseAutomatically() {
  const usable = state.voices.filter((voice) => !state.failedVoiceIds.includes(voice.identifier));
  return pickBestVoice(usable, context());
}

// A grown-up's pick stands only if it exists here and speaks this language.
function applyVoices(voices) {
  state.voices = voices;
  const chosen = state.choice && rankVoices(voices, context()).some((voice) => voice.identifier === state.choice) ? state.choice : null;
  state.voiceId = chosen || chooseAutomatically();
}

function installUnlock() {
  if (state.unlocked) return;
  const unlock = () => {
    document.removeEventListener('pointerup', unlock, true);
    state.unlocked = true;
    try {
      synth.speak(new SpeechSynthesisUtterance(''));
    } catch (e) {
      // Nothing to unlock on this browser.
    }
    try {
      [0, 1].forEach((slot) => audio(slot).play().catch(() => {}));
    } catch (e) {
      // No audio element support.
    }
    const pending = state.pendingText;
    state.pendingText = null;
    if (pending) speak(pending);
  };
  document.addEventListener('pointerup', unlock, true);
}

function audio(slot = 0) {
  if (!players[slot]) players[slot] = new Audio();
  return players[slot];
}

// Puts a recording in a player, unless it is already there (loaded ahead).
function load(element, src) {
  if (element.clipSrc === src) return;
  element.clipSrc = src;
  element.src = src;
  element.load();
}

// Sets everything up once; safe to call from many places.
export function initSpeech() {
  if (!readyPromise) {
    installUnlock();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
    });
    onLanguageChange(() => applyVoices(state.voices));
    readyPromise = (async () => {
      state.choice = await loadVoiceChoice();
      applyVoices(await waitForVoices());
      if (synth) synth.addEventListener('voiceschanged', () => applyVoices(readVoices()));
    })();
  }
  return readyPromise;
}

// ---- The queue: one sentence at a time, recording or device voice ----

function finish(token) {
  if (token === state.token) state.speaking = false;
}

function playQueue(sentences, index, token) {
  if (token !== state.token) return;
  if (index >= sentences.length) return finish(token);
  state.speaking = true;
  const sentence = sentences[index];
  const next = () => playQueue(sentences, index + 1, token);
  const url = clipUrl(sentence, getLanguage());
  const following = index + 1 < sentences.length ? clipUrl(sentences[index + 1], getLanguage()) : null;
  // `ready`: the recording was already downloaded (preloaded) when needed.
  // `asked`: its download had at least started (a preload asked for it), so
  // a recording that is not ready was only slow to arrive, not forgotten.
  bridge.voice.push({ text: sentence, source: url ? 'recording' : 'device', ready: Boolean(url && downloaded.has(url)), asked: Boolean(url && asked.has(url)) });
  if (url) playRecording(url, token, next, () => sayWithDevice(sentence, token, next), index % 2, following);
  else sayWithDevice(sentence, token, next);
}

// Downloaded recordings: url -> a promise of a blob: URL (or the url itself
// if the download failed, so the element can still try). The oldest are let
// go after MAX_CLIPS (a scene preloads up to a few hundred, ~7 KB each).
const MAX_CLIPS = 2500;
const clips = new Map();
// The urls whose download has finished (for tests: was it there in time?).
const downloaded = new Set();
// The urls a preload asked for before they were said (for tests: a late one
// that was asked for was slow, one never asked for was missed).
const asked = new Set();
function fetchClip(url) {
  if (!clips.has(url)) {
    const download = fetch(url)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      // An empty file counts as a failed download.
      .then((blob) => (blob.size ? URL.createObjectURL(blob) : url))
      .catch(() => url)
      .then((src) => {
        downloaded.add(url);
        return src;
      });
    clips.set(url, download);
    if (clips.size > MAX_CLIPS) {
      const [oldest, src] = clips.entries().next().value;
      clips.delete(oldest);
      downloaded.delete(oldest);
      asked.delete(oldest);
      src.then((value) => value.startsWith('blob:') && URL.revokeObjectURL(value));
    }
  }
  return clips.get(url);
}

// Starts downloading the recordings of a line (each sentence's, at once).
export function preload(text) {
  startDownloads(text, true);
}

function startDownloads(text, early) {
  if (!text) return;
  splitSentences(text).forEach((sentence) => {
    const url = clipUrl(sentence, getLanguage());
    if (url && early) asked.add(url);
    if (url) fetchClip(url);
  });
}

// Downloads the recordings of some lines; resolves once all are in (or
// failed). For lines made mid-scene (a quiz's new level).
export function preloadLines(lines) {
  const urls = lines.filter(Boolean).flatMap((line) => splitSentences(line).map((sentence) => clipUrl(sentence, getLanguage())));
  return preloadClips(urls.filter(Boolean));
}

// Downloads many recordings (a scene's, before it opens), a few at a time.
// Resolves once every one has downloaded or failed; onProgress(done, total).
const PARALLEL_DOWNLOADS = 12;
export function preloadClips(urls, { onProgress = () => {} } = {}) {
  const queue = [...new Set(urls)];
  queue.forEach((url) => asked.add(url));
  const total = queue.length;
  let done = 0;
  const worker = async () => {
    while (queue.length) {
      await fetchClip(queue.shift());
      done += 1;
      onProgress(done, total);
    }
  };
  return Promise.all(Array.from({ length: Math.min(PARALLEL_DOWNLOADS, total) }, worker)).then(() => total);
}

// `following`: the next sentence's recording, loaded into the other player
// while this one talks.
function playRecording(url, token, onDone, onFail, slot = 0, following = null) {
  fetchClip(url).then((src) => {
    if (token !== state.token) return;
    const element = audio(slot);
    element.onended = () => token === state.token && onDone();
    element.onerror = () => token === state.token && onFail();
    load(element, src);
    element.currentTime = 0;
    element.play().catch(() => token === state.token && onFail());
    if (following) {
      fetchClip(following).then((next) => {
        if (token === state.token) load(audio(1 - slot), next);
      });
    }
  });
}

// Some browsers now and then never say an utterance ended; don't wait for
// ever (about 0.1 s a character, plus a margin).
const longest = (sentence) => 3000 + sentence.length * 120;

function sayWithDevice(sentence, token, onDone, retried = false) {
  if (!synth) return onDone();
  let done = false;
  const once = () => {
    if (done || token !== state.token) return;
    done = true;
    clearTimeout(watchdog);
    onDone();
  };
  const watchdog = setTimeout(once, longest(sentence));
  const utterance = new SpeechSynthesisUtterance(sentence);
  // Keep a reference: Chrome can drop an unreferenced utterance mid-sentence.
  state.utterance = utterance;
  utterance.lang = speechLanguage();
  utterance.rate = RATE;
  utterance.pitch = PITCH;
  const voice = state.voiceId && state.native.get(state.voiceId);
  if (voice) utterance.voice = voice;
  utterance.onend = once;
  utterance.onerror = (event) => {
    // "interrupted"/"canceled" just mean we stopped it on purpose.
    if (token !== state.token || event.error === 'interrupted' || event.error === 'canceled') return;
    if (!retried && state.voiceId) {
      done = true;
      clearTimeout(watchdog);
      state.failedVoiceIds = [...state.failedVoiceIds, state.voiceId];
      const fallback = fallbackVoice(state.voices, state.failedVoiceIds, context());
      if (!state.choice) state.voiceId = fallback;
      sayWithDevice(sentence, token, onDone, true);
      return;
    }
    once();
  };
  synth.speak(utterance);
}

export function setNarration(enabled) {
  state.narration = enabled;
  if (!enabled) stop();
}

export function isNarrationOn() {
  return state.narration;
}

// Speaks `text`, replacing anything already being said. Skipped when
// narration is off, unless `force` (the child asked to hear it).
export function speak(text, { force = false } = {}) {
  if (!text || (!state.narration && !force)) return;
  bridge.spoken.push(text);
  const token = ++state.token;
  silence();
  if (!state.unlocked) {
    state.pendingText = text;
    return;
  }
  startDownloads(text, false);
  initSpeech().then(() => playQueue(splitSentences(text), 0, token));
}

function silence() {
  // Only when the device voice is talking: on some tablets cancel() holds up
  // the page for a moment, and a game calls speak() in the middle of its
  // frame (Letter Catcher, when the ball hits a letter).
  if (synth && (synth.speaking || synth.pending)) synth.cancel();
  players.forEach((player) => {
    player.onended = null;
    player.onerror = null;
    player.pause();
  });
}

export function stop() {
  state.token += 1;
  state.pendingText = null;
  state.speaking = false;
  silence();
}

export function isSpeaking() {
  return state.speaking;
}

export function currentVoiceName() {
  const voice = state.voices.find((v) => v.identifier === state.voiceId);
  return voice ? `${voice.name}${isOnlineVoice(voice) ? ' (online)' : ''}` : null;
}

// Device voices for the language, best first.
export async function listVoices() {
  await initSpeech();
  return rankVoices(state.voices, context());
}

// A grown-up's pick; null goes back to choosing automatically.
export async function chooseVoice(id) {
  await initSpeech();
  state.choice = id;
  state.failedVoiceIds = state.failedVoiceIds.filter((failed) => failed !== id);
  state.voiceId = id || chooseAutomatically();
  await saveVoiceChoice(id);
}

// The grown-up's pick (a voice id), or null for automatic.
export function voiceChoice() {
  return state.choice;
}
