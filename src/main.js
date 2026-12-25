import '@fontsource-variable/syne/wght.css';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import '@fontsource-variable/manrope/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import './styles/base.css';
import './styles/sections.css';
import './styles/responsive.css';

import { MODES, MODE_ORDER, SPACES, SPACE_ORDER } from './modes.js';
import { SoundScape } from './audio.js';
import { createExperience } from './scene.js';

const root = document.documentElement;
const body = document.body;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const delay = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

// Matches the camera in scene.js: 45° vertical FOV at z = 7.5.
const VISIBLE_HEIGHT = 2 * 7.5 * Math.tan((45 * Math.PI) / 360);

const canvas = document.getElementById('scene');
const preloader = document.getElementById('preloader');
const loaderBar = document.getElementById('loaderBar');
const loaderPct = document.getElementById('loaderPct');
const scrollBar = document.getElementById('scrollBar');
const siteNav = document.getElementById('siteNav');
const toast = document.getElementById('toast');
const heroSlot = document.querySelector('.hero-orb-slot');
const studioStage = document.querySelector('.studio-stage');
const closingSlot = document.querySelector('.closing-space:not(.closing-space--desktop)');
const manifestoSection = document.getElementById('manifesto');
const spacesSection = document.getElementById('spaces');
const consoleEl = document.getElementById('console');
const volumeInput = document.getElementById('volume');
const volumeOut = document.getElementById('volumeOut');
const signalTime = document.getElementById('signalTime');
const waveCanvas = document.getElementById('waveform');

const sectionEls = [...document.querySelectorAll('[data-section]')];
const navLinks = [...document.querySelectorAll('[data-nav]')];
const playButtons = [...document.querySelectorAll('[data-play-toggle]')];
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const spaceButtons = [...document.querySelectorAll('[data-space]')];
const revealEls = [...document.querySelectorAll('.reveal')];

function storedSpace() {
  try {
    const value = window.localStorage.getItem('aether-space');
    return SPACE_ORDER.includes(value) ? value : 'deepfield';
  } catch {
    return 'deepfield';
  }
}

const state = {
  mode: 'lucid',
  space: storedSpace(),
  playing: false,
  activeSection: 'hero',
  volume: 0.72,
  sceneReady: false,
  playStartedAt: 0,
  accumulatedPlay: 0,
  lastSecond: -1,
};

const audio = new SoundScape({ mode: state.mode, volume: state.volume });
const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let prefersReduced = reduceQuery.matches;

/* --------------------------------------------------------------------------
   Toast
   -------------------------------------------------------------------------- */
let toastTimer = 0;
function showToast(message, duration = 4200) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
}

/* Exploration progress — a gentle reason to keep wandering (persisted). */
function loadProgress() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem('aether-progress') || 'null');
    if (parsed && Array.isArray(parsed.spaces) && Array.isArray(parsed.moods)) return parsed;
  } catch {
    /* fresh start */
  }
  return { spaces: [], moods: [] };
}

const progress = loadProgress();

function saveProgress() {
  try {
    window.localStorage.setItem('aether-progress', JSON.stringify(progress));
  } catch {
    /* private mode — progress just won't persist */
  }
}

function renderSpacesProgress() {
  document.querySelectorAll('[data-spaces-progress]').forEach((el) => {
    el.textContent = `Spaces visited ${progress.spaces.length}/4 · Moods heard ${progress.moods.length}/3 — there is no hurry, and no end.`;
  });
}

function markProgress(kind, id) {
  if (!Array.isArray(progress[kind]) || progress[kind].includes(id)) return;
  progress[kind].push(id);
  saveProgress();
  renderSpacesProgress();
}

/* --------------------------------------------------------------------------
   3D scene
   -------------------------------------------------------------------------- */
let resolveSceneReady;
const sceneReady = new Promise((resolve) => {
  resolveSceneReady = resolve;
});

let experience = null;
try {
  experience = createExperience({
    canvas,
    onReady: () => {
      state.sceneReady = true;
      resolveSceneReady();
    },
    onFallback: (error) => {
      console.warn('WebGL scene fell back to the CSS orb.', error);
    },
  });
  experience.setAudioSource(() => audio.getLevels());
} catch (error) {
  console.warn('WebGL is unavailable — using the CSS fallback sculpture.', error);
  root.classList.add('no-webgl');
  resolveSceneReady();
}

/* --------------------------------------------------------------------------
   UI state
   -------------------------------------------------------------------------- */
function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function syncSignalCopy() {
  const mode = MODES[state.mode];
  document.querySelectorAll('[data-signal-state]').forEach((el) => {
    el.textContent = state.playing ? `Live — ${mode.name}` : 'Idle — waiting for you';
  });
}

function syncPlayingUI() {
  root.classList.toggle('is-playing', state.playing);
  playButtons.forEach((button) => {
    button.setAttribute('aria-pressed', state.playing ? 'true' : 'false');
    if (button.classList.contains('play-orb')) {
      button.setAttribute('aria-label', state.playing ? 'Pause the sculpture' : 'Play the sculpture');
    }
  });
  document.querySelectorAll('[data-play-label]').forEach((el) => {
    el.textContent = state.playing ? 'Pause the sculpture' : 'Play the sculpture';
  });
  document.querySelectorAll('[data-transport-label]').forEach((el) => {
    el.textContent = state.playing ? 'Now resonating — tap to pause' : 'Press play to awaken';
  });
  document.querySelectorAll('[data-sound-label]').forEach((el) => {
    el.textContent = state.playing ? 'Sound on' : 'Sound off';
  });
  document.querySelectorAll('[data-audio-status]').forEach((el) => {
    el.textContent = state.playing ? 'Resonating' : 'Audio off';
  });
  if (!state.playing) {
    state.lastSecond = -1;
  }
  syncSignalCopy();
}

function applyMode(modeKey, { immediate = false } = {}) {
  const mode = MODES[modeKey];
  if (!mode) return;
  state.mode = modeKey;

  root.style.setProperty('--accent', mode.css.accent);
  root.style.setProperty('--accent-2', mode.css.accent2);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', '#05060a');

  modeButtons.forEach((button) => {
    const active = button.dataset.mode === modeKey;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  document.querySelectorAll('[data-mode-name]').forEach((el) => (el.textContent = mode.name));
  document.querySelectorAll('[data-console-mode]').forEach((el) => (el.textContent = mode.name));
  document.querySelectorAll('[data-mode-key]').forEach((el) => (el.textContent = mode.keyLabel));
  document.querySelectorAll('[data-key-label]').forEach((el) => (el.textContent = mode.keyLabel));
  document.querySelectorAll('[data-mode-bpm]').forEach((el) => (el.textContent = `${mode.bpm} BPM`));
  document.querySelectorAll('[data-bpm-label]').forEach((el) => (el.textContent = `${mode.bpm} BPM`));
  document.querySelectorAll('[data-signal-key]').forEach((el) => (el.textContent = `${mode.keyLabel} · ${mode.bpm} BPM`));

  if (experience) experience.setMode(modeKey, immediate);
  audio.setMode(modeKey);
  markProgress('moods', modeKey);
  syncSignalCopy();
}

function applySpace(spaceKey, { immediate = false, announce = false } = {}) {
  const space = SPACES[spaceKey];
  if (!space) return;
  state.space = spaceKey;

  spaceButtons.forEach((button) => {
    const active = button.dataset.space === spaceKey;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  if (experience) experience.setSpace(spaceKey, immediate);
  try {
    window.localStorage.setItem('aether-space', spaceKey);
  } catch {
    /* stay in-memory only */
  }
  markProgress('spaces', spaceKey);
  if (announce) showToast(`Now in ${space.name} — ${space.tagline}`);
}

function syncVolume(rawValue) {
  const value = clamp(Number(rawValue) || 0, 0, 100);
  state.volume = value / 100;
  volumeInput.style.setProperty('--fill', `${value}%`);
  volumeOut.textContent = String(Math.round(value));
  audio.setVolume(state.volume);
}

let toggling = false;
async function togglePlayback() {
  if (toggling) return;
  toggling = true;
  try {
    if (!state.playing) {
      await audio.play();
      state.playing = true;
      state.playStartedAt = performance.now();
      syncPlayingUI();
    } else {
      audio.pause();
      state.accumulatedPlay += (performance.now() - state.playStartedAt) / 1000;
      state.playing = false;
      syncPlayingUI();
    }
  } catch (error) {
    console.warn('Audio could not start:', error);
    state.playing = false;
    audio.pause();
    syncPlayingUI();
    showToast(error && error.message ? error.message : 'Audio could not start. Tap play to try again.');
  } finally {
    toggling = false;
  }
}

playButtons.forEach((button) => button.addEventListener('click', togglePlayback));

modeButtons.forEach((button, index) => {
  button.addEventListener('click', () => {
    if (button.dataset.mode !== state.mode) applyMode(button.dataset.mode);
  });
  button.addEventListener('keydown', (event) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    let nextIndex = index;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (index + 1) % modeButtons.length;
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = (index - 1 + modeButtons.length) % modeButtons.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = modeButtons.length - 1;
    const next = modeButtons[nextIndex];
    next.focus();
    if (next.dataset.mode !== state.mode) applyMode(next.dataset.mode);
  });
});

volumeInput.addEventListener('input', (event) => syncVolume(event.target.value));

/* --------------------------------------------------------------------------
   Poster export (Canvas Design idea from the 48 Antigravity Skills doc:
   turn the live scene into a shareable visual poster, exported as PNG)
   -------------------------------------------------------------------------- */
const exportPosterBtn = document.getElementById('exportPoster');
let exportingPoster = false;

function posterFileName(mode) {
  const slug = mode.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `aether-${slug}-${new Date().toISOString().slice(0, 10)}.png`;
}

function drawPosterOverlay(ctx, width, height, mode) {
  const pad = Math.round(width * 0.055);
  const displayFont = '"Syne Variable", "Manrope Variable", system-ui, sans-serif';
  const monoFont = '"Geist Mono Variable", ui-monospace, monospace';
  const paper = 'rgba(243, 240, 232, 0.96)';

  // Readability gradients top + bottom (the live frame stays untouched in the middle).
  let gradient = ctx.createLinearGradient(0, 0, 0, height * 0.26);
  gradient.addColorStop(0, 'rgba(4, 6, 11, 0.55)');
  gradient.addColorStop(1, 'rgba(4, 6, 11, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height * 0.26);

  gradient = ctx.createLinearGradient(0, height * 0.6, 0, height);
  gradient.addColorStop(0, 'rgba(4, 6, 11, 0)');
  gradient.addColorStop(1, 'rgba(4, 6, 11, 0.84)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, height * 0.6, width, height * 0.4);

  // Fine inset frame.
  const inset = Math.max(14, Math.round(width * 0.012));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1.5, width * 0.0012);
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

  // Top: wordmark + volume line.
  const topY = Math.round(height * 0.09);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = paper;
  ctx.font = `700 ${Math.round(width * 0.027)}px ${displayFont}`;
  ctx.fillText('AETHER°', pad, topY);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(243, 240, 232, 0.62)';
  ctx.font = `${Math.round(width * 0.0155)}px ${monoFont}`;
  ctx.fillText('VOL. 01 — GENERATIVE LIGHT & SOUND', width - pad, topY);
  ctx.textAlign = 'left';

  // Bottom: accent rule, mood title, key/tempo line, date.
  const ruleY = height - Math.round(height * 0.212);
  const ruleGradient = ctx.createLinearGradient(pad, 0, pad + width * 0.1, 0);
  ruleGradient.addColorStop(0, mode.css.accent);
  ruleGradient.addColorStop(1, mode.css.accent2);
  ctx.fillStyle = ruleGradient;
  ctx.fillRect(pad, ruleY, Math.round(width * 0.1), Math.max(4, Math.round(width * 0.004)));

  ctx.fillStyle = paper;
  ctx.font = `700 ${Math.round(width * 0.06)}px ${displayFont}`;
  ctx.fillText(mode.name, pad, height - Math.round(height * 0.118));

  ctx.fillStyle = mode.css.accent;
  ctx.font = `${Math.round(width * 0.018)}px ${monoFont}`;
  const subtitle = `${mode.keyLabel} · ${mode.bpm} BPM — SYNTHESIZED LIVE IN YOUR BROWSER`;
  ctx.fillText(subtitle, pad, height - Math.round(height * 0.062));

  const date = new Date()
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    .replace(',', '')
    .toUpperCase();
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(243, 240, 232, 0.6)';
  ctx.fillText(date, width - pad, height - Math.round(height * 0.062));
  ctx.textAlign = 'left';
}

async function exportPoster() {
  if (exportingPoster) return;
  if (!experience || root.classList.contains('no-webgl')) {
    showToast('Poster export needs the live 3D scene — WebGL is unavailable here.');
    return;
  }

  const label = exportPosterBtn ? exportPosterBtn.querySelector('[data-poster-label]') : null;
  const originalLabel = label ? label.textContent : '';
  exportingPoster = true;
  if (exportPosterBtn) exportPosterBtn.disabled = true;
  if (label) label.textContent = 'Rendering poster…';

  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;

    // Fresh frame, copied synchronously in the same task — no await in between.
    const source = experience.captureFrame();
    const mode = MODES[state.mode];
    const landscape = source.width >= source.height;
    const targetWidth = landscape ? 1920 : 1440;
    const targetHeight = Math.round((targetWidth * source.height) / Math.max(1, source.width));

    const poster = document.createElement('canvas');
    poster.width = targetWidth;
    poster.height = targetHeight;
    const posterCtx = poster.getContext('2d');
    posterCtx.drawImage(source, 0, 0, targetWidth, targetHeight);
    drawPosterOverlay(posterCtx, targetWidth, targetHeight, mode);

    const blob = await new Promise((resolve, reject) => {
      poster.toBlob((value) => (value ? resolve(value) : reject(new Error('Poster could not be rendered.'))), 'image/png');
    });

    const url = URL.createObjectURL(blob);
    const fileName = posterFileName(mode);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`Poster saved — ${fileName}`, 3800);
  } catch (error) {
    console.warn('Poster export failed:', error);
    showToast('Could not export the poster. Try again in a moment.');
  } finally {
    exportingPoster = false;
    if (exportPosterBtn) exportPosterBtn.disabled = false;
    if (label && originalLabel) label.textContent = originalLabel;
  }
}

if (exportPosterBtn) exportPosterBtn.addEventListener('click', exportPoster);

/* --------------------------------------------------------------------------
   Clip export (Remotion / programmatic-video idea from the same doc,
   realised natively: record the live WebGL canvas with MediaRecorder)
   -------------------------------------------------------------------------- */
const exportClipBtn = document.getElementById('exportClip');
const CLIP_SECONDS = 6;
let exportingClip = false;

function clipMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  return candidates.find((type) => {
    try {
      return MediaRecorder.isTypeSupported(type);
    } catch {
      return false;
    }
  }) || '';
}

function clipFileName(mode, mimeType) {
  const slug = mode.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  return `aether-${slug}-clip-${new Date().toISOString().slice(0, 10)}.${ext}`;
}

async function exportClip() {
  if (exportingClip || exportingPoster) return;
  if (!experience || root.classList.contains('no-webgl')) {
    showToast('Clip export needs the live 3D scene — WebGL is unavailable here.');
    return;
  }
  const mimeType = clipMimeType();
  const stream = mimeType ? experience.captureStream(30) : null;
  if (!mimeType || !stream) {
    showToast('Video recording is not supported in this browser — try the PNG poster instead.');
    return;
  }

  const label = exportClipBtn ? exportClipBtn.querySelector('[data-clip-label]') : null;
  const originalLabel = label ? label.textContent : '';
  exportingClip = true;
  if (exportClipBtn) exportClipBtn.disabled = true;

  const chunks = [];
  let recorder = null;
  let countdown = null;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) chunks.push(event.data);
    };
    const stopped = new Promise((resolve) => {
      recorder.onstop = resolve;
    });

    let remaining = CLIP_SECONDS;
    if (label) label.textContent = `Recording… ${remaining}s`;
    countdown = window.setInterval(() => {
      remaining -= 1;
      if (label && remaining > 0) label.textContent = `Recording… ${remaining}s`;
    }, 1000);

    recorder.start(250);
    await delay(CLIP_SECONDS * 1000);
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());

    const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
    if (!blob.size) throw new Error('Clip came back empty.');
    const url = URL.createObjectURL(blob);
    const fileName = clipFileName(MODES[state.mode], mimeType);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`Clip saved — ${fileName}`, 3800);
  } catch (error) {
    console.warn('Clip export failed:', error);
    showToast('Could not record the clip. Try the PNG poster instead.');
  } finally {
    if (countdown) window.clearInterval(countdown);
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
    }
    exportingClip = false;
    if (exportClipBtn) exportClipBtn.disabled = false;
    if (label && originalLabel) label.textContent = originalLabel;
  }
}

if (exportClipBtn) exportClipBtn.addEventListener('click', exportClip);

/* --------------------------------------------------------------------------
   Ambient mode (UI Animation idea from the doc: strip the chrome away and
   leave a fullscreen, living sculpture; F toggles, Esc exits)
   -------------------------------------------------------------------------- */
const ambientBtn = document.getElementById('ambientToggle');
let hadFullscreen = false;

function setAmbient(on, { syncFullscreen = true } = {}) {
  const active = root.classList.contains('is-ambient');
  if (on === active) return;
  root.classList.toggle('is-ambient', on);
  if (ambientBtn) ambientBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  updateScroll();

  if (on) {
    if (!state.playing) togglePlayback();
    if (syncFullscreen && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } else if (syncFullscreen && document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
}

if (ambientBtn) {
  ambientBtn.addEventListener('click', () => setAmbient(!root.classList.contains('is-ambient')));
}

spaceButtons.forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.space !== state.space) applySpace(button.dataset.space, { announce: true });
  });
});

/* --------------------------------------------------------------------------
   Stay a while: session clock + drift (slow auto-journey through rooms/moods)
   -------------------------------------------------------------------------- */
const sessionStart = performance.now();
const sessionClockEls = document.querySelectorAll('[data-session-clock]');
window.setInterval(() => {
  const text = formatTime((performance.now() - sessionStart) / 1000);
  sessionClockEls.forEach((el) => {
    el.textContent = text;
  });
}, 1000);

const driftBtn = document.getElementById('driftToggle');
let driftOn = false;
let driftTimer = 0;
let driftTickCount = 0;

function driftStep() {
  driftTickCount += 1;
  const nextSpace = SPACE_ORDER[(SPACE_ORDER.indexOf(state.space) + 1) % SPACE_ORDER.length];
  applySpace(nextSpace);
  if (driftTickCount % 2 === 0) {
    const nextMode = MODE_ORDER[(MODE_ORDER.indexOf(state.mode) + 1) % MODE_ORDER.length];
    applyMode(nextMode);
    if (!state.playing) togglePlayback();
  }
  showToast(`Drifting — ${SPACES[nextSpace].name} · ${MODES[state.mode].name}`, 3400);
}

function setDrift(on) {
  driftOn = on;
  if (driftBtn) {
    driftBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    const label = driftBtn.querySelector('[data-drift-label]');
    if (label) {
      label.textContent = on ? 'Drifting — tap to stop the journey' : 'Start drift — let the rooms change on their own';
    }
  }
  if (on) {
    driftTimer = window.setInterval(driftStep, 60000);
    showToast('Drift on — a new room every minute. Settle in.', 3600);
  } else if (driftTimer) {
    window.clearInterval(driftTimer);
    driftTimer = 0;
  }
}

if (driftBtn) driftBtn.addEventListener('click', () => setDrift(!driftOn));

// Leaving native fullscreen with Esc also leaves ambient mode.
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) {
    hadFullscreen = true;
  } else if (hadFullscreen) {
    hadFullscreen = false;
    setAmbient(false, { syncFullscreen: false });
  }
});

window.addEventListener('keydown', (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const target = event.target;
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (event.key === 'Escape' && root.classList.contains('is-ambient')) {
    setAmbient(false);
  } else if (event.key === 'f' || event.key === 'F') {
    setAmbient(!root.classList.contains('is-ambient'));
  }
});

if (consoleEl) {
  consoleEl.addEventListener(
    'pointermove',
    (event) => {
      const rect = consoleEl.getBoundingClientRect();
      consoleEl.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`);
      consoleEl.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`);
    },
    { passive: true }
  );
}

/* --------------------------------------------------------------------------
   Waveform canvas
   -------------------------------------------------------------------------- */
const waveCtx = waveCanvas ? waveCanvas.getContext('2d') : null;
let waveWidth = 0;
let waveHeight = 0;
let waveDpr = 1;
let waveBars = 0;
let barHeights = new Float32Array(0);
let signalSecondText = '';

function roundedBar(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

function resizeWave() {
  if (!waveCanvas || !waveCtx) return;
  const rect = waveCanvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  waveWidth = rect.width;
  waveHeight = rect.height;
  waveDpr = Math.min(window.devicePixelRatio || 1, 2);
  waveCanvas.width = Math.round(waveWidth * waveDpr);
  waveCanvas.height = Math.round(waveHeight * waveDpr);
  waveBars = waveWidth < 400 ? 32 : 48;
  barHeights = new Float32Array(waveBars);
}

function drawSignal(now) {
  window.requestAnimationFrame(drawSignal);
  if (!waveCanvas || !waveCtx || waveWidth < 2) return;

  // Session clock
  if (state.playing) {
    const seconds = state.accumulatedPlay + (now - state.playStartedAt) / 1000;
    const text = formatTime(seconds);
    if (text !== signalSecondText) {
      signalSecondText = text;
      signalTime.textContent = text;
    }
  }

  const t = now / 1000;
  const mode = MODES[state.mode];
  const playing = state.playing && audio.ctx && audio.ctx.state === 'running';
  const wave = playing ? audio.getWaveform() : null;
  const levels = playing ? audio.getLevels() : null;
  const energy = levels ? levels.energy : 0;

  const ctx = waveCtx;
  const w = waveWidth;
  const h = waveHeight;
  ctx.setTransform(waveDpr, 0, 0, waveDpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const gap = Math.max(2, w * 0.0065);
  const barWidth = Math.max(1.5, (w - gap * (waveBars - 1)) / waveBars);
  const totalWidth = barWidth * waveBars + gap * (waveBars - 1);
  const startX = (w - totalWidth) / 2;
  const maxBarHeight = h * 0.84;

  // Soft centre line, always visible.
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = 'rgba(243, 240, 232, 0.18)';
  ctx.fillRect(startX, h / 2 - 0.5, totalWidth, 1);
  ctx.globalAlpha = 1;

  const gradient = ctx.createLinearGradient(startX, 0, startX + totalWidth, 0);
  gradient.addColorStop(0, mode.css.accent2);
  gradient.addColorStop(0.52, mode.css.accent);
  gradient.addColorStop(1, mode.css.accent2);
  ctx.fillStyle = gradient;
  ctx.globalAlpha = playing ? 0.96 : 0.44;

  for (let i = 0; i < waveBars; i += 1) {
    const u = waveBars > 1 ? i / (waveBars - 1) : 0.5;
    const envelope = 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * u), 1.15);
    let target;

    if (playing && wave) {
      const sampleIndex = Math.min(wave.length - 1, Math.floor(u * (wave.length - 1)));
      const amplitude = Math.abs((wave[sampleIndex] - 128) / 128);
      target = clamp(
        0.045 + amplitude * 2.65 * envelope * (0.78 + energy * 0.7) + energy * 0.08 * envelope,
        0.04,
        1
      );
    } else {
      const breathe = 0.5 + 0.5 * Math.sin(t * 1.25 + i * 0.46);
      const cross = 0.5 + 0.5 * Math.sin(t * 0.58 - i * 0.24 + 1.4);
      target = 0.055 + envelope * (0.07 + 0.19 * breathe * cross);
    }

    const easing = playing ? 0.44 : 0.085;
    barHeights[i] += (target - barHeights[i]) * easing;
    const barHeight = Math.max(2.4, barHeights[i] * maxBarHeight);
    const x = startX + i * (barWidth + gap);
    const y = (h - barHeight) / 2;
    roundedBar(ctx, x, y, barWidth, barHeight, barWidth / 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

if (waveCanvas && waveCtx) {
  resizeWave();
  if ('ResizeObserver' in window) {
    const waveObserver = new ResizeObserver(resizeWave);
    waveObserver.observe(waveCanvas);
  }
  window.requestAnimationFrame(drawSignal);
}

/* --------------------------------------------------------------------------
   Scroll choreography + orb docking
   -------------------------------------------------------------------------- */
function worldYForRect(rect, viewportHeight) {
  const centerY = rect.top + rect.height / 2;
  return ((viewportHeight / 2 - centerY) * VISIBLE_HEIGHT) / viewportHeight;
}

function computePose(section) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const aspect = width / Math.max(1, height);
  const visibleWidth = VISIBLE_HEIGHT * aspect;
  const desktop = width > 980;

  if (desktop) {
    const heroScale = clamp(0.78 + (aspect - 1.25) * 0.3, 0.74, 0.92);
    const rightX = clamp(0.2 * visibleWidth, 1.55, 2.7);
    const leftX = -clamp(0.25 * visibleWidth, 1.8, 2.95);
    const closingX = clamp(0.225 * visibleWidth, 1.7, 2.85);

    if (section === 'manifesto') {
      return { x: clamp(0.385 * visibleWidth, 2.6, 4.4), y: -0.06, scale: clamp(heroScale * 0.82, 0.68, 0.84), opacity: 0.36 };
    }
    if (section === 'spaces') {
      return { x: clamp(0.4 * visibleWidth, 2.8, 4.4), y: -0.05, scale: clamp(heroScale * 0.88, 0.7, 0.9), opacity: 0.45 };
    }
    if (section === 'studio') {
      return { x: leftX, y: 0.05, scale: clamp(heroScale * 0.9, 0.7, 0.88), opacity: 1 };
    }
    if (section === 'closing') {
      return { x: closingX, y: 0.03, scale: clamp(heroScale * 0.94, 0.74, 0.92), opacity: 1 };
    }
    return { x: rightX, y: 0.08, scale: heroScale, opacity: 1 };
  }

  const mobileScale = clamp(visibleWidth / 6.25, 0.42, 0.78);

  if (section === 'hero' && heroSlot) {
    return {
      x: 0,
      y: clamp(worldYForRect(heroSlot.getBoundingClientRect(), height), -2.3, 2.3),
      scale: mobileScale,
      opacity: 1,
    };
  }
  if (section === 'studio' && studioStage) {
    return {
      x: 0,
      y: clamp(worldYForRect(studioStage.getBoundingClientRect(), height), -2.15, 2.15),
      scale: mobileScale * 0.93,
      opacity: 1,
    };
  }
  if (section === 'closing' && closingSlot) {
    return {
      x: 0,
      y: clamp(worldYForRect(closingSlot.getBoundingClientRect(), height), -2.15, 2.15),
      scale: mobileScale,
      opacity: 1,
    };
  }

  if (section === 'spaces' && spacesSection) {
    const rect = spacesSection.getBoundingClientRect();
    return {
      x: Math.min(visibleWidth * 0.2, 1.2),
      y: clamp(worldYForRect(rect, height) * 0.2, -2.0, 2.0),
      scale: mobileScale * 0.8,
      opacity: 0.35,
    };
  }

  // Mobile manifesto: let the sculpture glow softly at the right edge.
  const rect = manifestoSection ? manifestoSection.getBoundingClientRect() : { top: 0, height: height };
  return {
    x: Math.min(visibleWidth * 0.17, 1.2),
    y: clamp(worldYForRect(rect, height) * 0.15, -2.0, 2.0),
    scale: mobileScale * 0.72,
    opacity: 0.3,
  };
}

function ambientPose() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const aspect = width / Math.max(1, height);
  const visibleWidth = VISIBLE_HEIGHT * aspect;
  if (width > 980) {
    return { x: 0, y: 0, scale: clamp(0.78 + (aspect - 1.25) * 0.3, 0.74, 0.92), opacity: 1 };
  }
  return { x: 0, y: 0, scale: clamp(visibleWidth / 6.25, 0.42, 0.78), opacity: 1 };
}

function getActiveSection() {
  const doc = document.documentElement;
  const scrollY = window.scrollY || doc.scrollTop || 0;
  if (scrollY + window.innerHeight >= doc.scrollHeight - 4) return 'closing';
  const anchor = window.innerHeight * 0.46;
  let active = 'hero';
  for (const section of sectionEls) {
    if (section.getBoundingClientRect().top <= anchor) active = section.dataset.section;
  }
  return active;
}

const wordGroups = [...document.querySelectorAll('.reveal-words')].map((el) => ({
  el,
  words: [...el.querySelectorAll('.w')],
  lastLit: -1,
}));

function updateWordReveal() {
  if (prefersReduced) {
    wordGroups.forEach((group) => {
      group.words.forEach((word) => word.classList.add('is-lit'));
      group.lastLit = group.words.length;
    });
    return;
  }
  const viewport = window.innerHeight;
  const start = viewport * 0.88;
  const end = viewport * 0.32;
  wordGroups.forEach((group) => {
    const rect = group.el.getBoundingClientRect();
    const total = rect.height + (start - end);
    const progress = clamp((start - rect.top) / total, 0, 1);
    const lit = Math.round(progress * group.words.length * 1.06);
    const litCount = clamp(lit, 0, group.words.length);
    if (litCount !== group.lastLit) {
      group.lastLit = litCount;
      group.words.forEach((word, index) => word.classList.toggle('is-lit', index < litCount));
    }
  });
}

function updateScroll() {
  const doc = document.documentElement;
  const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
  const scrollY = window.scrollY || doc.scrollTop || 0;
  const progress = clamp(scrollY / maxScroll, 0, 1);
  if (scrollBar) scrollBar.style.transform = `scaleX(${progress.toFixed(4)})`;
  if (siteNav) siteNav.classList.toggle('is-scrolled', scrollY > 32);

  const active = getActiveSection();
  if (active !== state.activeSection) {
    state.activeSection = active;
    root.dataset.section = active;
    navLinks.forEach((link) => link.classList.toggle('is-active', link.dataset.nav === active));
  }

  if (experience) {
    const pose = root.classList.contains('is-ambient') ? ambientPose() : computePose(active);
    experience.setPose(pose);
    root.style.setProperty('--scene-opacity', String(pose.opacity));
  }

  updateWordReveal();
}

let scrollTicking = false;
function requestScrollUpdate() {
  if (scrollTicking) return;
  scrollTicking = true;
  window.requestAnimationFrame(() => {
    scrollTicking = false;
    updateScroll();
  });
}

window.addEventListener('scroll', requestScrollUpdate, { passive: true });
window.addEventListener('resize', requestScrollUpdate, { passive: true });
window.addEventListener('orientationchange', requestScrollUpdate, { passive: true });

/* --------------------------------------------------------------------------
   Scroll reveals
   -------------------------------------------------------------------------- */
function revealAll() {
  revealEls.forEach((el) => el.classList.add('in-view'));
  wordGroups.forEach((group) => {
    group.words.forEach((word) => word.classList.add('is-lit'));
    group.lastLit = group.words.length;
  });
}

if ('IntersectionObserver' in window && !prefersReduced) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -7% 0px', threshold: 0.1 }
  );
  revealEls.forEach((el) => revealObserver.observe(el));
} else {
  revealAll();
}

if (reduceQuery.addEventListener) {
  reduceQuery.addEventListener('change', (event) => {
    prefersReduced = event.matches;
    if (prefersReduced) revealAll();
    updateScroll();
  });
}

/* --------------------------------------------------------------------------
   Custom cursor
   -------------------------------------------------------------------------- */
function initCursor() {
  const cursor = document.getElementById('cursor');
  if (!cursor) return;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!finePointer || prefersReduced) return;

  const ring = cursor.querySelector('.cursor-ring');
  root.classList.add('has-cursor');

  let targetX = window.innerWidth / 2;
  let targetY = window.innerHeight / 2;
  let ringX = targetX;
  let ringY = targetY;
  let visible = false;
  let hovering = false;

  const setVisible = (next) => {
    if (visible === next) return;
    visible = next;
    root.classList.toggle('is-cursor-visible', visible);
  };

  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      targetX = event.clientX;
      targetY = event.clientY;
      if (!visible) {
        ringX = targetX;
        ringY = targetY;
        setVisible(true);
      }
      const interactive = event.target instanceof Element && event.target.closest('a, button, input, label, [role="button"]');
      if (interactive !== hovering) {
        hovering = Boolean(interactive);
        cursor.classList.toggle('is-hover', hovering);
      }
    },
    { passive: true }
  );

  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') return;
    setVisible(true);
  });

  root.addEventListener('pointerleave', () => setVisible(false));
  root.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'touch') setVisible(true);
  });
  window.addEventListener('blur', () => setVisible(false));

  function tick() {
    window.requestAnimationFrame(tick);
    ringX += (targetX - ringX) * 0.18;
    ringY += (targetY - ringY) * 0.18;
    cursor.style.setProperty('--cx', `${targetX.toFixed(1)}px`);
    cursor.style.setProperty('--cy', `${targetY.toFixed(1)}px`);
    if (ring) ring.style.transform = `translate3d(${(ringX - targetX).toFixed(2)}px, ${(ringY - targetY).toFixed(2)}px, 0)`;
  }
  tick();
}

initCursor();

/* --------------------------------------------------------------------------
   Boot sequence
   -------------------------------------------------------------------------- */
let loaderValue = 0;
let loaderDone = false;

function paintLoader(value) {
  const rounded = clamp(Math.round(value), 0, 100);
  if (loaderBar) loaderBar.style.width = `${rounded}%`;
  if (loaderPct) loaderPct.textContent = String(rounded).padStart(3, '0');
}

function startLoaderTicker() {
  if (!preloader) return;
  paintLoader(0);
  const timer = window.setInterval(() => {
    if (loaderDone) {
      window.clearInterval(timer);
      return;
    }
    const cap = state.sceneReady ? 94 : 86;
    const step = loaderValue < 45 ? 3.2 : loaderValue < 75 ? 1.9 : 0.9;
    loaderValue = Math.min(cap, loaderValue + step);
    paintLoader(loaderValue);
  }, 70);
}

function finishBoot() {
  if (loaderDone) return;
  loaderDone = true;
  loaderValue = 100;
  paintLoader(100);
  body.classList.add('is-loaded');
  root.classList.remove('is-loading');
  window.setTimeout(() => {
    if (preloader) {
      preloader.classList.add('is-done');
      preloader.setAttribute('aria-hidden', 'true');
    }
    window.setTimeout(() => preloader && preloader.classList.add('is-gone'), 1100);
    updateScroll();
  }, 220);
}

async function boot() {
  startLoaderTicker();
  const minTime = delay(prefersReduced ? 450 : 1250);
  const windowLoaded = new Promise((resolve) => {
    if (document.readyState === 'complete') resolve();
    else {
      window.addEventListener('load', resolve, { once: true });
      window.setTimeout(resolve, 3600);
    }
  });
  const fontsReady = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, delay(2200)]) : Promise.resolve();

  await Promise.all([
    minTime,
    Promise.race([sceneReady, delay(3200)]),
    Promise.race([windowLoaded, delay(3600)]),
    fontsReady,
  ]);
  finishBoot();
}

/* Initial state */
applyMode(state.mode, { immediate: true });
applySpace(state.space, { immediate: true });
renderSpacesProgress();
syncVolume(72);
syncPlayingUI();
updateScroll();
boot();

if (import.meta.env.DEV) {
  window.__AETHER__ = {
    state,
    audio,
    computePose,
    updateScroll,
    get experience() {
      return experience;
    },
  };
}

// Hide the boot screen if the tab was restored from the back/forward cache.
window.addEventListener('pageshow', () => {
  if (!loaderDone) finishBoot();
});
