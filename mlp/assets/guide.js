'use strict';

const byId = id => document.getElementById(id);
const nav = byId('weeks');
const content = byId('content');
const studyPane = content.closest('main');
const mobileView = matchMedia('(max-width: 650px)');
const search = byId('search');
const searchForm = byId('global-search');
const searchToggle = byId('search-toggle');
const sidebarResize = byId('sidebar-resize');
const layout = document.querySelector('.layout');
const searchCourse = byId('search-course');
const searchUnit = byId('search-unit');
const searchCompletion = byId('search-completion');
const searchKind = byId('search-kind');
const filters = [searchCourse, searchUnit, searchCompletion, searchKind];
const player = byId('player');
const playerFrame = byId('player-frame');
const previewDialog = byId('markdown-viewer');
const previewMarkdown = createMarkdownViewer(previewDialog, request);
const playerComplete = byId('player-complete');
const playerNext = byId('player-next');
const chooser = byId('app-chooser');
const about = byId('about');
byId('about-toggle')?.addEventListener('click', () => about.showModal());
const kinds = {Video:['▶','Lecture'], Notebook:['◇','Lab'], Quiz:['?','Quiz'],
  Assignment:['✎','Assignment'], Reference:['≡','Reading'], Slides:['≡','Slides'],
  'Online lab':['↗','Online lab'], Project:['✎','Project']};
const programTitles = {ml:'Machine Learning Specialization', project:'Project checkpoint',
  dl:'Deep Learning Specialization', fast:'fast.ai', mit:'MIT 6.S191'};
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const volumeBoostGain = 2;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const syncAmbience = window.createAmbience?.(byId('ambient'), player);
const universe = byId('scene-view') && window.createEclipse?.(byId('motion'), reducedMotion, syncAmbience);
const dialogs = new MutationObserver(() => {
  universe?.refresh();
  syncAmbience?.();
});
for (const dialog of document.querySelectorAll('dialog')) {
  dialogs.observe(dialog, {attributes:true, attributeFilter:['open']});
}
const units = [];
const unitById = new Map();
const sections = new Map();
const courseBlocks = new Map();
const programBlocks = new Map();
const lastWeekByCourse = new Map();
const studySteps = new Map();
let activeWeek;
let activeItem;
let activeScroll;
let lastSavedPosition;
let positionTimer;
let studyView = false;
let hideCompleted = false;
let videoPositions = {};
let visitedFiles = new Set();
let watching;
let exerciseIndex;
let completed = new Set();
let canSave = false;
let serverStopped = false;
let importingData = false;
const pendingWrites = new Set();
let viewGeneration = 0;
let noticeTimer;
let chooserRequest;
let searchTimer;
let celebrationTimer;
let audio;
let activityRequest = 0;
let showProgressActivity;
let sidebarSave = Promise.resolve();
let sidebarDrag;
const savingCompletions = new Set();

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#icon-' + name);
  svg.append(use);
  return svg;
}

function anchor(label, href, local = true) {
  const link = el('a', label);
  link.href = href;
  if (local) link.dataset.route = '';
  else {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  return link;
}

function weekLabel(week) {
  const match = /^(Week|Lecture|Lab|Lesson) (\d+) · (.+)$/.exec(week.title);
  return match ? {type: match[1], number:match[2], title:match[3]} : {title:week.title};
}

function button(label, action, className) {
  const node = el('button', label, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

async function whileOpening(control, open) {
  const label = [...control.childNodes];
  const accessibleName = control.getAttribute('aria-label');
  const hadFocus = control === document.activeElement;
  const link = control.matches('a');
  if (link) control.setAttribute('aria-disabled', 'true');
  else control.disabled = true;
  control.setAttribute('aria-busy', 'true');
  if (accessibleName) control.setAttribute('aria-label', 'Opening…');
  control.textContent = 'Opening…';
  const minimum = new Promise(resolve => setTimeout(resolve, 2000));
  try {
    return await open();
  } finally {
    await minimum;
    control.replaceChildren(...label);
    if (accessibleName) control.setAttribute('aria-label', accessibleName);
    control.removeAttribute('aria-busy');
    if (link) control.removeAttribute('aria-disabled');
    else control.disabled = false;
    if (hadFocus && control.isConnected && document.activeElement === document.body) {
      control.focus({preventScroll:true});
    }
  }
}

function showSearch(open, focus = true) {
  searchForm.hidden = !open;
  searchToggle.setAttribute('aria-expanded', String(open));
  if (!open) byId('search-filters').open = false;
  if (focus) (open ? search : searchToggle).focus({preventScroll:true});
}

function sidebarLimit() {
  return Math.max(220, Math.min(528, layout.clientWidth - 400));
}

function syncSidebarRange() {
  if (!sidebarResize || mobileView.matches) return;
  sidebarResize.setAttribute('aria-valuemax', String(sidebarLimit()));
  sidebarResize.setAttribute('aria-valuenow', String(Math.round(nav.getBoundingClientRect().width)));
}

function setSidebarWidth(width) {
  const value = Math.round(Math.max(220, Math.min(sidebarLimit(), width)));
  layout.style.setProperty('--sidebar-width', value + 'px');
  syncSidebarRange();
  return value;
}

function saveSidebarWidth() {
  if (!canSave || serverStopped) return;
  const width = sidebarResize.getAttribute('aria-valuenow');
  sidebarSave = sidebarSave.then(() => request('sidebar/' + width, {method:'POST', keepalive:true}))
    .catch(error => note(error.message, true));
}

sidebarResize?.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  sidebarDrag = {pointer:event.pointerId, x:event.clientX, width:nav.getBoundingClientRect().width};
  sidebarResize.blur();
  sidebarResize.setPointerCapture(event.pointerId);
  layout.classList.add('resizing');
});

window.addEventListener('pointermove', event => {
  if (sidebarDrag?.pointer === event.pointerId) setSidebarWidth(sidebarDrag.width + event.clientX - sidebarDrag.x);
});

function finishSidebarDrag(event) {
  if (sidebarDrag?.pointer !== event.pointerId) return;
  if (event.type !== 'pointerup') setSidebarWidth(sidebarDrag.width);
  else {
    setSidebarWidth(sidebarDrag.width + event.clientX - sidebarDrag.x);
    saveSidebarWidth();
  }
  sidebarDrag = undefined;
  layout.classList.remove('resizing');
}

for (const event of ['pointerup', 'pointercancel']) window.addEventListener(event, finishSidebarDrag);
window.addEventListener('blur', () => {
  if (sidebarDrag) finishSidebarDrag({type:'pointercancel', pointerId:sidebarDrag.pointer});
});
sidebarResize?.addEventListener('keydown', event => {
  const width = nav.getBoundingClientRect().width;
  const step = event.shiftKey ? 48 : 16;
  const sizes = {ArrowLeft:width - step, ArrowRight:width + step, Home:220, End:sidebarLimit()};
  if (!Object.hasOwn(sizes, event.key)) return;
  event.preventDefault();
  setSidebarWidth(sizes[event.key]);
  saveSidebarWidth();
});
const sidebarObserver = new ResizeObserver(syncSidebarRange);
sidebarObserver.observe(layout);

function note(message, error = false) {
  clearTimeout(noticeTimer);
  const status = byId('status');
  status.classList.toggle('error', error);
  status.textContent = message;
  noticeTimer = setTimeout(() => { status.textContent = ''; }, 5500);
}

async function request(path, options = {}) {
  if (serverStopped) throw new Error('MLP is stopped. Start it again from your terminal or launcher.');
  const responsePromise = fetch(path, options);
  if (options.method === 'POST') pendingWrites.add(responsePromise);
  try {
    const response = await responsePromise;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || 'The local guide could not complete this request.');
    return payload;
  } finally {
    pendingWrites.delete(responsePromise);
  }
}

async function openLocal(path) {
  try {
    const data = await request(path, {method:'POST'});
    note(data.message);
    return true;
  } catch (error) {
    note(error.message, true);
    return false;
  }
}

async function copyPath(file, terminal) {
  try {
    const data = await request('path/' + file);
    const text = terminal ? data.shell : data.path;
    try {
      await navigator.clipboard.writeText(text);
      note(terminal ? 'Terminal-ready path copied.' : 'File path copied.');
    } catch {
      window.prompt('Copy this file path', text);
    }
  } catch (error) {
    note(error.message, true);
  }
}

async function chooseApp(file, visitKey) {
  chooserRequest?.abort();
  const controller = new AbortController();
  chooserRequest = controller;
  const list = byId('chooser-apps');
  const error = byId('chooser-error');
  byId('chooser-file').textContent = '';
  error.textContent = '';
  list.textContent = 'Finding installed apps…';
  chooser.showModal();
  try {
    const data = await request('apps/' + file, {signal: controller.signal});
    if (controller.signal.aborted) return;
    byId('chooser-file').textContent = data.name;
    list.replaceChildren();
    const other = el('details', undefined, 'other-apps');
    other.append(el('summary', 'Other installed apps'));
    for (const app of data.apps) {
      const element = button(app.name, event => whileOpening(event.currentTarget, async () => {
        try {
          const result = await request('open/' + file + '/with/' + app.key, {method:'POST'});
          recordVisit(visitKey);
          if (controller.signal.aborted) return;
          chooser.close();
          note(result.message);
        } catch (failure) {
          if (!controller.signal.aborted) error.textContent = failure.message;
        }
      }), 'app-choice');
      if (app.detail) {
        element.append(el('span', app.detail));
        list.append(element);
      } else {
        other.append(element);
      }
    }
    if (other.children.length > 1) list.append(other);
    if (!data.apps.length) list.textContent = 'No file-opening apps were found.';
  } catch (failure) {
    if (!controller.signal.aborted) {
      list.replaceChildren();
      error.textContent = failure.message;
    }
  }
}

chooser.addEventListener('close', () => chooserRequest?.abort());

function saveVideo(session, force = false) {
  const {media, key} = session;
  if (!key || !session.restored || media.readyState === 0) return;
  const seconds = media.ended || media.duration - media.currentTime < 3 ? 0 : Math.floor(media.currentTime);
  if (seconds === session.saved || (!force && Math.abs(seconds - session.saved) < 8)) return;
  session.saved = seconds;
  videoPositions[key] = seconds;
  request('playback/' + key + '/' + seconds, {method:'POST', keepalive:true}).catch(() => {});
}

function sampleAmbient(media) {
  const canvas = el('canvas');
  canvas.width = 2;
  canvas.height = 2;
  const context = canvas.getContext('2d', {willReadFrequently:true});
  const paint = () => {
    if (reducedMotion.matches || !context || media.readyState < 2) return;
    try {
      context.drawImage(media, 0, 0, 2, 2);
      const pixels = context.getImageData(0, 0, 2, 2).data;
      const tone = column => {
        const base = column * 4;
        const shade = [0, 1, 2].map(i => Math.round((pixels[base + i] + pixels[base + 8 + i]) * .34));
        return 'rgb(' + shade.join(' ') + ' / .85)';
      };
      player.style.setProperty('--ambient-left', tone(0));
      player.style.setProperty('--ambient-right', tone(1));
    } catch {
      clearInterval(timer);
    }
  };
  const timer = setInterval(paint, 480);
  return () => {
    clearInterval(timer);
    player.style.removeProperty('--ambient-left');
    player.style.removeProperty('--ambient-right');
  };
}

function showPlaybackFeedback(session, label, side = 'center') {
  clearTimeout(session.feedbackTimer);
  session.hud.textContent = label;
  session.hud.dataset.side = side;
  session.hud.classList.add('visible');
  session.feedbackTimer = setTimeout(() => session.hud.classList.remove('visible'), 1250);
}

function seekVideo(seconds) {
  const session = watching;
  if (!session) return;
  const {media} = session;
  const side = seconds < 0 ? 'left' : 'right';
  if (media.error) return;
  if (!Number.isFinite(media.duration)) {
    session.pendingSeek += seconds;
    showPlaybackFeedback(session, session.pendingSeek ? 'Seek queued' : 'Seek canceled', side);
    return;
  }
  const before = media.currentTime;
  const target = Math.max(0, Math.min(before + seconds, media.duration));
  if (target === before) {
    showPlaybackFeedback(session, seconds < 0 ? 'Start of video' : 'End of video', side);
    return;
  }
  media.currentTime = target;
  const now = performance.now();
  const delta = target - before;
  session.seekTotal = now - session.lastSeek < 650 && Math.sign(session.seekTotal) === Math.sign(delta)
    ? session.seekTotal + delta : delta;
  session.lastSeek = now;
  const total = session.seekTotal;
  showPlaybackFeedback(session, (total < 0 ? '↶ −' : '↷ +') +
    Number(Math.abs(total).toFixed(1)) + 's', side);
}

function changePlaybackSpeed(direction) {
  const session = watching;
  if (!session) return;
  const current = session.media.playbackRate;
  const speed = direction > 0 ? speeds.find(n => n > current) : speeds.findLast(n => n < current);
  if (speed !== undefined) session.media.playbackRate = speed;
  showPlaybackFeedback(session, session.media.playbackRate + '× speed');
}

function playerSvg(paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function updateVolumeBoostButton(boosted, session = watching) {
  const buttonEl = session?.boostButton;
  if (!buttonEl) return;
  buttonEl.setAttribute('aria-pressed', String(boosted));
  const label = buttonEl.querySelector('.player-boost-label') || buttonEl;
  label.textContent = boosted ? '2×' : 'Boost';
}

function findNextStep(currentStep) {
  if (!currentStep?.id) return;
  const current = studySteps.get(currentStep.id);
  if (!current) return;
  const all = [...studySteps.values()];
  const index = all.indexOf(current);
  return index >= 0 ? all[index + 1] : undefined;
}

function updatePlayerNext() {
  if (!playerNext) return;
  const next = findNextStep(watching?.step);
  playerNext.hidden = !next;
  if (!next) return;
  const hasVideo = next.item.links.some(link => link.action === 'play');
  const label = (hasVideo ? 'Next video: ' : 'Next: ') + next.item.title;
  playerNext.title = label + ' (Shift+N)';
  playerNext.setAttribute('aria-label', label);
}

function goToNextStep() {
  const next = findNextStep(watching?.step);
  if (!next) return;
  const videoLink = next.item.links.find(link => link.action === 'play');
  if (videoLink) {
    play(videoLink, next.item.title, next.item);
    navigate(lessonPath(next));
  } else {
    player.close();
    navigate(lessonPath(next));
  }
}

function mountPlayerControls(session, plyrRoot) {
  const bar = plyrRoot?.querySelector('.plyr__controls');
  if (!bar) return;

  const controlButton = (title, ariaLabel, keys, className, onClick) => {
    const btn = el('button', undefined, 'plyr__controls__item plyr__control ' + className);
    btn.type = 'button';
    btn.title = title;
    btn.setAttribute('aria-label', ariaLabel);
    if (keys) btn.setAttribute('aria-keyshortcuts', keys);
    btn.addEventListener('click', onClick);
    return btn;
  };

  const seekBack = controlButton('Rewind 10s (← or J)', 'Rewind 10 seconds', 'ArrowLeft J', 'player-seek', () => seekVideo(-10));
  seekBack.append(playerSvg(['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5']), el('span', '10'));

  const seekForward = controlButton('Skip ahead 10s (→ or L)', 'Skip ahead 10 seconds', 'ArrowRight L', 'player-seek', () => seekVideo(10));
  seekForward.append(playerSvg(['M21 12a9 9 0 1 1-3-6.7L21 8', 'M21 3v5h-5']), el('span', '10'));

  const rateGroup = el('div', undefined, 'plyr__controls__item player-rate');
  rateGroup.setAttribute('role', 'group');
  rateGroup.setAttribute('aria-label', 'Playback speed');
  const speedDown = el('button', undefined, 'plyr__control');
  speedDown.type = 'button';
  speedDown.title = 'Slower (Shift+,)';
  speedDown.setAttribute('aria-label', 'Slower');
  speedDown.setAttribute('aria-keyshortcuts', 'Shift+,');
  speedDown.append(playerSvg(['M5 12h14']));
  speedDown.addEventListener('click', () => changePlaybackSpeed(-1));
  const rateLabel = el('span', '1×', 'playback-rate');
  rateLabel.setAttribute('aria-label', 'Current playback speed');
  const speedUp = el('button', undefined, 'plyr__control');
  speedUp.type = 'button';
  speedUp.title = 'Faster (Shift+.)';
  speedUp.setAttribute('aria-label', 'Faster');
  speedUp.setAttribute('aria-keyshortcuts', 'Shift+.');
  speedUp.append(playerSvg(['M12 5v14M5 12h14']));
  speedUp.addEventListener('click', () => changePlaybackSpeed(1));
  rateGroup.append(speedDown, rateLabel, speedUp);

  const boostButton = controlButton('Volume boost (B)', 'Volume boost', 'B', 'player-boost', toggleVolumeBoost);
  boostButton.setAttribute('aria-pressed', 'false');
  boostButton.append(
    playerSvg(['M11 5 6 9H3v6h3l5 4Z', 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13']),
    el('span', 'Boost', 'player-boost-label')
  );

  const playButton = bar.querySelector('[data-plyr="play"]');
  if (playButton) playButton.after(seekBack, seekForward);
  else bar.prepend(seekBack, seekForward);

  const rightAnchor = bar.querySelector('[data-plyr="captions"]') ||
    bar.querySelector('.plyr__menu') ||
    bar.querySelector('[data-plyr="pip"]') ||
    bar.querySelector('[data-plyr="fullscreen"]');
  if (rightAnchor) rightAnchor.before(rateGroup, boostButton);
  else bar.append(rateGroup, boostButton);

  session.rateLabel = rateLabel;
  session.boostButton = boostButton;
  updateVolumeBoostButton(session.boosted, session);
}

function toggleVolumeBoost() {
  const session = watching;
  if (!session) return;
  const next = !session.boosted;
  if (next && !session.audioGain) {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) throw new Error('Web Audio unavailable');
      const context = new Context();
      const source = context.createMediaElementSource(session.media);
      const gain = context.createGain();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -1;
      limiter.knee.value = 4;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;
      source.connect(gain).connect(limiter).connect(context.destination);
      session.audioContext = context;
      session.audioGain = gain;
    } catch {
      showPlaybackFeedback(session, 'Volume boost unavailable');
      return;
    }
  }
  session.boosted = next;
  if (session.audioContext?.state === 'suspended') {
    session.audioContext.resume().catch(() => {});
  }
  const target = next ? volumeBoostGain : 1;
  if (session.audioGain) {
    session.audioGain.gain.setTargetAtTime(target, session.audioContext.currentTime, 0.02);
  }
  updateVolumeBoostButton(next);
  showPlaybackFeedback(session, next ? 'Volume boost 2×' : 'Volume boost off');
}

function updatePlayerCompletion() {
  const id = watching?.step?.id;
  playerComplete.hidden = !id || !canSave;
  playerComplete.disabled = !id || savingCompletions.has(id);
  playerComplete.textContent = completed.has(id) ? '✓ Completed' : 'Mark complete';
  playerComplete.setAttribute('aria-pressed', String(completed.has(id)));
}

function play(link, title, step) {
  if (watching) closePlayback();
  const media = el('video');
  media.id = 'video';
  media.controls = true;
  media.playsInline = true;
  media.preload = 'metadata';
  const abort = new AbortController();
  const options = {signal:abort.signal};
  const saved = videoPositions[link.resumeKey] || 0;
  const hud = el('div', '', 'playback-feedback');
  hud.setAttribute('role', 'status');
  const session = {media, hud, step, key:link.resumeKey, visitKey:link.visitKey, file:link.file,
                   saved, restored:false, pendingSeek:0, abort, controls:null, boosted:false,
                   rateLabel:null, boostButton:null,
                   audioContext:null, audioGain:null, stopAmbient:sampleAmbient(media)};
  watching = session;
  updatePlayerCompletion();
  updatePlayerNext();

  const playerContext = byId('player-context');
  byId('playing').textContent = title;
  playerContext.hidden = true;
  if (link.captions !== undefined) {
    const track = el('track');
    track.kind = 'captions';
    track.src = 'captions/' + link.captions;
    track.srclang = 'en';
    track.label = 'English';
    media.append(track);
  }
  media.addEventListener('loadedmetadata', () => {
    if (saved > 0 && saved < media.duration - 3) {
      media.currentTime = saved;
      playerContext.textContent = 'Resumed at ' + new Date(saved * 1000).toISOString().slice(11, 19);
      playerContext.hidden = false;
    }
    session.restored = true;
    if (session.pendingSeek) seekVideo(session.pendingSeek);
    session.pendingSeek = 0;
  }, {...options, once:true});
  media.addEventListener('timeupdate', () => saveVideo(session), options);
  media.addEventListener('ratechange', () => {
    const rate = media.playbackRate + '×';
    if (session.rateLabel) session.rateLabel.textContent = rate;
    showPlaybackFeedback(session, rate + ' speed');
  }, options);
  for (const event of ['pause', 'seeked', 'ended']) {
    media.addEventListener(event, () => saveVideo(session, true), options);
  }
  media.addEventListener('error', () => {
    playerContext.textContent = 'This video could not play in the guide. Open it in VLC.';
    playerContext.hidden = false;
    session.hud.classList.remove('visible');
  }, options);
  playerFrame.replaceChildren(media);
  media.src = 'file/' + link.file;
  if (!player.open) player.showModal();
  playerFrame.focus({preventScroll:true});
  if (window.Plyr) {
    try {
      session.controls = new window.Plyr(media, {
        title, iconUrl:'assets/plyr/plyr.svg', blankVideo:'assets/plyr/blank.mp4',
        controls:['play-large','play','progress','current-time','duration','mute','volume','captions','settings','pip','fullscreen'],
        settings:['captions','speed','loop'], speed:{selected:1, options:speeds},
        captions:{active:false, language:'en', update:true}, tooltips:{controls:true, seek:true},
        keyboard:{focused:false, global:false}, invertTime:false, storage:{enabled:false},
      });
    } catch {
      media.controls = true;
    }
  }
  const plyrRoot = media.closest('.plyr');
  if (plyrRoot) mountPlayerControls(session, plyrRoot);
  (plyrRoot || playerFrame).append(hud);
  recordVisit(link.parentVisitKey || link.visitKey);
  media.play().catch(() => {});
}

playerNext?.addEventListener('click', goToNextStep);
playerComplete.addEventListener('click', () => {
  const id = watching?.step?.id;
  if (id) setCompletion(id, !completed.has(id));
});

window.addEventListener('keydown', event => {
  const target = event.target;
  if (!watching || !player.open || event.altKey || event.ctrlKey || event.metaKey ||
      event.isComposing || target.closest?.('select, textarea, input:not([type="range"]), [contenteditable]')) return;
  const {media, controls} = watching;
  const key = event.key.toLowerCase();
  const inSettings = target.closest?.('.plyr__menu__container');
  if (inSettings && key.startsWith('arrow')) return;
  if (key === 'escape') {
    const settings = playerFrame.querySelector('button[data-plyr="settings"][aria-expanded="true"]');
    if (settings) {
      event.preventDefault();
      if (!inSettings) settings.click();
    }
    return;
  }
  if (target.matches?.('input[data-plyr="volume"]') && key.startsWith('arrow')) return;
  if (key === 'k' || (key === ' ' && !target.closest?.('button, a, input'))) {
    if (event.repeat) return event.preventDefault();
    if (media.paused) media.play().catch(() => {});
    else media.pause();
  } else if (key === 'j' || key === 'l' || key === 'arrowleft' || key === 'arrowright') {
    seekVideo(key === 'j' || key === 'arrowleft' ? -10 : 10);
  } else if (/^[0-9]$/.test(key) && Number.isFinite(media.duration)) {
    media.currentTime = media.duration * Number(key) / 10;
    showPlaybackFeedback(watching, Number(key) * 10 + '%');
  } else if (key === 'm') {
    media.muted = !media.muted;
    showPlaybackFeedback(watching, media.muted ? 'Muted' : 'Sound on');
  } else if (key === 'n' && event.shiftKey) {
    goToNextStep();
  } else if (key === 'b') {
    toggleVolumeBoost();
  } else if (key === 'arrowup' || key === 'arrowdown') {
    media.volume = Math.max(0, Math.min(1, media.volume + (key === 'arrowup' ? .1 : -.1)));
    showPlaybackFeedback(watching, 'Volume ' + Math.round(media.volume * 100) + '%');
  } else if (key === 'c' && media.textTracks.length) {
    if (controls) controls.toggleCaptions();
    else {
      const track = media.textTracks[0];
      track.mode = track.mode === 'showing' ? 'hidden' : 'showing';
    }
  } else if (key === 'f') {
    if (controls) controls.fullscreen.toggle();
    else if (document.fullscreenElement) document.exitFullscreen()?.catch(() => {});
    else playerFrame.requestFullscreen?.().catch(() => {});
  } else if (key === '<' || key === '>' || (event.shiftKey && ['Comma', 'Period'].includes(event.code))) {
    changePlaybackSpeed(key === '>' || (key !== '<' && event.code === 'Period') ? 1 : -1);
  } else return;
  event.preventDefault();
  event.stopPropagation();
}, {capture:true});

window.addEventListener('pagehide', () => {
  if (watching) saveVideo(watching, true);
});

function closePlayback() {
  if (!watching) return;
  const session = watching;
  watching = undefined;
  clearTimeout(session.feedbackTimer);
  byId('player-celebration').replaceChildren();
  session.stopAmbient();
  session.audioContext?.close().catch(() => {});
  saveVideo(session, true);
  session.abort.abort();
  session.media.pause();
  session.controls?.destroy();
  session.media.removeAttribute('src');
  session.media.load();
  playerFrame.replaceChildren();
}

player.addEventListener('close', () => {
  if (!player.open) closePlayback();
});

function applyVisited(row, key) {
  if (!key) return;
  row.dataset.visitKey = key;
  row.toggleAttribute('data-visited', visitedFiles.has(key));
}

function recordVisit(key) {
  if (!key || visitedFiles.has(key)) return;
  visitedFiles.add(key);
  const rows = document.querySelectorAll('.row[data-visit-key="' + key + '"]');
  rows.forEach(row => row.setAttribute('data-visited', ''));
  request('visited/' + key, {method:'POST', keepalive:true}).catch(() => {
    visitedFiles.delete(key);
    document.querySelectorAll('.row[data-visit-key="' + key + '"]')
      .forEach(row => row.removeAttribute('data-visited'));
  });
}

function action(link, title, primary = false, step) {
  if (link.action === 'browse') return anchor(link.label, '#exercise/' + link.file);
  if (link.action === 'external') return anchor(link.label, link.url, false);
  const opening = open => button(link.label, event => whileOpening(event.currentTarget, open), primary ? 'primary' : '');
  if (link.action === 'play') return opening(() => play(link, title, step));
  if (link.action === 'tasks') {
    const tasks = button(link.label, () => previewMarkdown(link.file, title, {taskSheet:true}));
    tasks.classList.add('task-sheet-button');
    tasks.title = 'Open tasks for ' + title;
    tasks.setAttribute('aria-label', 'Tasks for ' + title);
    tasks.setAttribute('aria-haspopup', 'dialog');
    return tasks;
  }
  if (link.markdown && link.action !== 'view') return opening(() => {
    recordVisit(link.visitKey);
    return previewMarkdown(link.file, title);
  });
  if (link.action === 'vlc' || link.action === 'open') {
    const route = 'open/' + link.file + (link.action === 'vlc' ? '/vlc' : '');
    return opening(async () => {
      if (await openLocal(route)) recordVisit(link.visitKey);
    });
  }
  const fileLink = anchor(link.label, 'file/' + link.file, false);
  if (primary) {
    fileLink.className = 'primary';
    const open = event => {
      if (fileLink.getAttribute('aria-disabled') === 'true') event.preventDefault();
      else whileOpening(fileLink, () => recordVisit(link.visitKey));
    };
    fileLink.addEventListener('click', open);
    fileLink.addEventListener('auxclick', event => { if (event.button === 1) open(event); });
  } else fileLink.addEventListener('click', () => recordVisit(link.visitKey));
  return fileLink;
}

function actions(links, title, compact = false, step) {
  const wrapper = el('div', undefined, 'actions');
  if (!links.length) return wrapper;
  if (!compact) {
    wrapper.append(...links.map(link => action(link, title, false, step)));
    return wrapper;
  }
  const taskSheet = links.find(link => link.action === 'tasks');
  const [first, ...remaining] = links.filter(link => link.action !== 'tasks');
  if (first) {
    const main = action(first.file !== undefined && first.action !== 'browse' ? {...first, label:'Open'} : first,
                        title, true, step);
    main.title = first.action === 'play' ? 'Play in the guide' : first.label;
    wrapper.append(main);
  }
  if (taskSheet) wrapper.append(action(taskSheet, title));
  if (!first || first.file === undefined || first.action === 'browse') return wrapper;
  const more = el('details', undefined, 'file-actions');
  const summary = el('summary', '⋯');
  summary.setAttribute('aria-label', 'More file actions');
  summary.title = 'More file actions';
  const menu = el('div', undefined, 'file-menu');
  menu.append(
    button('Open with', () => chooseApp(first.file, first.visitKey)),
    button('Show in file manager', () => openLocal('open/' + first.file + '/folder')),
    button('Copy path for terminal', () => copyPath(first.file, true)),
    button('Copy raw path', () => copyPath(first.file, false)),
  );
  if (remaining.length) {
    menu.append(el('hr'), ...remaining.map(link =>
      action(link.action === 'play' ? {...link, parentVisitKey:first.visitKey} : link, title, false, step)));
  }
  menu.addEventListener('click', event => {
    if (!event.target.closest('button, a')) return;
    if (menu.contains(document.activeElement)) summary.focus({preventScroll:true});
    more.open = false;
  });
  more.append(summary, menu);
  wrapper.append(more);
  return wrapper;
}

function trackCount(list) {
  return list.filter(step => step.item.id && completed.has(step.item.id)).length;
}

function updateProgress() {
  byId('header-progress').hidden = !canSave;
  byId('header-completed').textContent = completed.size.toLocaleString() + (byId('header-today') ? '' : ' total');
  for (const [id, block] of courseBlocks) {
    const section = sections.get(id);
    const done = trackCount(section.steps);
    block.stats.hidden = !canSave || !section.steps.length;
    block.progress.max = section.steps.length || 1;
    block.progress.value = done;
    block.count.textContent = done + '/' + section.steps.length;
  }
}

function scheduleStudyDay() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(3, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate()+1);
  setTimeout(() => {
    refreshHeaderActivity();
    scheduleStudyDay();
  }, next-now+100);
}

async function refreshHeaderActivity() {
  if ((!canSave && !showProgressActivity) || serverStopped) return;
  const generation = ++activityRequest;
  try {
    const data = await request('activity');
    if (generation === activityRequest) {
      byId('header-today').textContent = data.completedToday.toLocaleString();
      const streak = byId('header-streak');
      streak.parentElement.classList.toggle('burning', data.completedToday > 0);
      streak.textContent = data.currentStreak.toLocaleString() + 'd';
      showProgressActivity?.(data);
    }
  } catch (error) {
    if (generation === activityRequest) showProgressActivity?.(null, error);
  }
}

function unlockCompletionSound() {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audio ||= new Context();
    return audio.resume().catch(() => {});
  } catch {
    // The visual confirmation also works when audio is unavailable.
  }
}

function playCompletionSound(level) {
  if (audio?.state !== 'running' || !byId('chimes')?.checked) return;
  const notes = [
    [659.25, 880],
    [587.33, 739.99, 880],
    [523.25, 659.25, 783.99, 1046.5],
    [523.25, 659.25, 783.99, 987.77, 1046.5],
  ][level];
  const start = audio.currentTime;
  notes.forEach((pitch, index) => {
    const time = start + index * .075;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = pitch;
    gain.gain.setValueAtTime(.0001, time);
    gain.gain.exponentialRampToValueAtTime(.095, time + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, time + .28);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(time);
    oscillator.stop(time + .29);
  });
}

function celebrateCompletion({item, week}, row, soundReady) {
  const {section} = week;
  const group = item.group || 'Study material';
  const weekSteps = section.steps.filter(step => step.week === week);
  const topicSteps = weekSteps.filter(step => (step.item.group || 'Study material') === group);
  const programSteps = [...sections.values()].filter(course => course.program === section.program)
    .flatMap(course => course.steps);
  const milestones = [];
  const done = list => list.length > 0 && trackCount(list) === list.length;
  if (done(topicSteps) && topicSteps.length < weekSteps.length) milestones.push(group + ' complete');
  if (done(weekSteps)) {
    const {type, number} = weekLabel(week);
    milestones.push(type ? type + ' ' + number + ' complete' : week.title + ' complete');
  }
  const courseDone = done(section.steps);
  const programDone = programSteps.length > section.steps.length && done(programSteps);
  if (courseDone) milestones.push(section.title + ' complete');
  if (programDone) {
    milestones.push(programTitles[section.program] + ' complete');
  }
  const level = programDone ? 3 : courseDone ? 2 : milestones.length ? 1 : 0;
  soundReady?.then(() => playCompletionSound(level));

  const notice = byId(player.open ? 'player-celebration' : 'celebration');
  clearTimeout(celebrationTimer);
  byId('celebration').replaceChildren();
  byId('player-celebration').replaceChildren();
  notice.dataset.level = level;
  const mark = el('span', level ? '✦' : '✓', 'celebration-mark');
  mark.setAttribute('aria-hidden', 'true');
  const text = el('div');
  text.append(el('strong', milestones.at(-1) || 'Item complete'));
  text.append(el('span', [item.title, ...milestones.slice(0, -1)].join(' · ')));
  notice.append(mark, text);
  celebrationTimer = setTimeout(() => notice.replaceChildren(), level ? 6500 : 3500);
  if (row && !reducedMotion.matches) {
    row.animate([{outline:'2px solid var(--accent)', outlineOffset:'-2px'},
                 {outline:'2px solid transparent', outlineOffset:'-2px'}], {duration:240});
  }
}

function syncCompletion(id) {
  const row = byId('step-' + id);
  const checkbox = row?.querySelector('.study-step input');
  if (checkbox) {
    checkbox.checked = completed.has(id);
    checkbox.disabled = !canSave || savingCompletions.has(id);
    row.classList.toggle('completed', checkbox.checked);
  }
  updatePlayerCompletion();
  return row;
}

async function setCompletion(id, next) {
  const step = studySteps.get(id);
  if (!canSave || !step || savingCompletions.has(id)) return;
  rememberStep(step.week, step.item);
  const soundReady = next && byId('chimes')?.checked ? unlockCompletionSound() : undefined;
  savingCompletions.add(id);
  const check = byId('step-' + id)?.querySelector('input');
  if (check) check.disabled = true;
  updatePlayerCompletion();
  try {
    await request('progress/' + id + '/' + (next ? 'complete' : 'incomplete'), {method:'POST'});
    if (next) completed.add(id);
    else completed.delete(id);
    const row = syncCompletion(id);
    updateProgress();
    const tools = byId('week-progress');
    if (tools?.dataset.showItem === id) delete tools.dataset.showItem;
    updateWeekProgress();
    refreshHeaderActivity();
    if (next) celebrateCompletion(step, row, soundReady);
    if (searchCompletion.value) render();
  } catch (error) {
    if (player.open) {
      const context = byId('player-context');
      context.textContent = error.message;
      context.hidden = false;
    } else note(error.message, true);
  } finally {
    savingCompletions.delete(id);
    syncCompletion(id);
  }
}

function studyScroll() {
  return Math.max(0, Math.round(mobileView.matches ? -studyPane.getBoundingClientRect().top : studyPane.scrollTop));
}

function moveStudyPane(scroll) {
  if (mobileView.matches) {
    window.scrollTo(0, scroll > 0 ? studyPane.getBoundingClientRect().top + window.scrollY + scroll : 0);
  } else {
    studyPane.scrollTop = scroll;
  }
}

function saveStudyPosition(week = activeWeek, item = activeItem, scroll = studyScroll()) {
  if (!week || !canSave || serverStopped || importingData) return;
  if (studyView && week === activeWeek) activeScroll = scroll;
  const position = week.id + '/' + (item || '-') + '/' + (scroll ?? '-');
  if (position === lastSavedPosition) return;
  lastSavedPosition = position;
  request('position/' + position, {method:'POST', keepalive:true}).catch(() => {
    if (lastSavedPosition === position) lastSavedPosition = undefined;
  });
}

function rememberStep(week, item) {
  if (studyView && week === activeWeek) {
    activeItem = item.id;
    saveStudyPosition();
  } else {
    saveStudyPosition(week, item.id, null);
  }
}

function saveVisiblePosition() {
  if (studyView && !(mobileView.matches && nav.classList.contains('expanded'))) {
    saveStudyPosition();
  }
}

function schedulePositionSave() {
  clearTimeout(positionTimer);
  positionTimer = setTimeout(saveVisiblePosition, 200);
}

function studyRow(item, week) {
  const isAssignment = item.kind === 'Assignment' || item.kind === 'Project' ||
    (item.kind === 'Notebook' && !item.optional && week.section.tier === 'core');
  const row = el('div', undefined, 'row' + (isAssignment ? ' task' : '') +
    (item.kind === 'Reference' ? ' reading' : ''));
  const label = el(item.id ? 'label' : 'div', undefined, item.id ? 'study-step' : '');
  if (item.id) {
    row.id = 'step-' + item.id;
    const check = el('input');
    check.type = 'checkbox';
    check.checked = completed.has(item.id);
    check.disabled = !canSave || savingCompletions.has(item.id);
    check.setAttribute('aria-label', 'Mark complete: ' + item.title);
    row.classList.toggle('completed', check.checked);
    check.addEventListener('change', () => setCompletion(item.id, check.checked));
    label.append(check);
  }
  const title = el('span');
  const [icon, kind] = kinds[item.kind] || ['', item.kind];
  row.dataset.kind = item.kind;
  const badge = el('span', undefined, 'kind');
  const symbol = el('b', icon);
  symbol.setAttribute('aria-hidden', 'true');
  badge.append(symbol, ' ' + kind);
  title.append(badge, el('span', item.title, 'title'));
  if (week.section.program !== 'mit' && (item.optional || week.section.tier === 'optional')) {
    title.append(el('span', 'Optional', 'tag'));
  }
  if (item.kind === 'Online lab') title.append(el('span', 'On Coursera', 'tag'));
  if (item.note) title.append(el('span', item.note, 'item-note'));
  const videoKey = item.links.find(link => link.action === 'play')?.resumeKey;
  if (videoPositions[videoKey]) {
    const time = new Date(videoPositions[videoKey] * 1000).toISOString().slice(11, 19);
    title.append(el('span', 'Resume at ' + time, 'tag'));
  }
  applyVisited(row, item.links[0]?.visitKey);
  row.addEventListener('click', event => {
    if (event.target.closest('.actions button, .actions a')) rememberStep(week, item);
  });
  label.append(title);
  row.append(label, actions(item.links, item.title, true, item));
  return row;
}

function heading(label, title, text, links = []) {
  const node = el('div', undefined, 'weekhead');
  if (label) node.append(el('p', label, 'eyebrow'));
  node.append(el('h2', title));
  if (text) node.append(el('p', text, 'file-source'));
  if (links.length) {
    const tools = actions(links, title);
    tools.className = 'week-tools';
    node.append(tools);
  }
  return node;
}

function topic(label) {
  const node = el('section', undefined, 'topic');
  node.append(el('h3', label));
  return node;
}

function lessonPath({week, item}) {
  return '#' + week.id + (item?.id ? '/' + item.id : '');
}

function nextUnfinished(steps) {
  return steps.find(step => !step.item.optional && !completed.has(step.item.id)) ||
    steps.find(step => !completed.has(step.item.id));
}

function progressMeter(label, steps) {
  const progress = el('progress', undefined, 'course-completion');
  progress.max = steps.length || 1;
  progress.value = trackCount(steps);
  progress.setAttribute('aria-label', label);
  return progress;
}

function selectedPath(hash) {
  const [id, unit, item] = hash.split('/');
  const week = unitById.get(id + '/' + unit);
  if (week) return {week, item:studySteps.get(item)?.week === week ? item : undefined};
  if (studySteps.has(id)) return {week:studySteps.get(id).week, item:id};
  const section = sections.get(id);
  if (section) return {week:lastWeekByCourse.get(id) || section.units[0]};
  return {week:activeWeek || units[0]};
}

function updateWeekProgress() {
  const tools = byId('week-progress');
  if (!tools) return;
  const {steps} = activeWeek;
  const next = nextUnfinished(steps);
  const count = trackCount(steps);
  tools.querySelector('progress').value = count;
  tools.querySelector('.week-tally').textContent = count + ' of ' + steps.length + ' complete';
  const jump = tools.querySelector('.continue');
  const rail = tools.querySelector('.rail');
  steps.forEach(({item}, index) => {
    const mark = rail.children[index];
    mark.classList.toggle('done', completed.has(item.id));
    const upcoming = next?.item === item;
    mark.classList.toggle('next', upcoming);
    mark.title = (upcoming ? 'Up next' : completed.has(item.id) ? 'Completed' : 'Incomplete') + ' · ' + item.title;
  });
  jump.title = next ? 'Next unfinished · ' + next.item.title : '';
  const key = tools.querySelector('.next-key');
  key.hidden = !next;
  key.title = jump.title;
  jump.hidden = !next;
  if (next) jump.href = lessonPath(next);
  const toggle = tools.querySelector('button');
  toggle.textContent = hideCompleted ? 'Show completed' : 'Hide completed';
  const list = byId('week-lessons');
  const picker = tools.querySelector('select');
  for (const [index, group] of Array.from(list.children).entries()) {
    let visible = false;
    for (const row of group.querySelectorAll('.row')) {
      const id = row.id.slice(5);
      const hide = hideCompleted && tools.dataset.showItem !== id && completed.has(id);
      if (hide && row.contains(document.activeElement)) (next ? jump : toggle).focus({preventScroll:true});
      row.hidden = hide;
      visible ||= !row.hidden;
    }
    group.hidden = !visible;
    if (picker) picker.options[index + 1].disabled = !visible;
  }
  byId('week-all-done').hidden = !(hideCompleted && [...list.children].every(group => group.hidden));
}

function renderWeek(week, focusItem) {
  const {section} = week;
  const info = weekLabel(week);
  const period = info.type ? ' · ' + info.type + ' ' + info.number : '';
  const tier = section.tier === 'optional' ? ' · Optional' : '';
  const links = (week.links || []).map(link => link.action === 'browse' ? {...link, action:'open'} : link);
  if (!links.length) links.push(...section.links);
  if (section.source) links.push({label:'Official course ↗', action:'external', url:section.source});
  const cover = heading(section.title + period + tier, info.title, '', links);
  cover.classList.add('cover');
  content.append(cover);
  const list = el('div');
  list.id = 'week-lessons';
  if (canSave && week.steps.length) {
    const tools = el('div', undefined, 'week-progress');
    tools.id = 'week-progress';
    if (focusItem) tools.dataset.showItem = focusItem;
    const tally = el('span', undefined, 'week-tally');
    tally.setAttribute('role', 'status');
    const meter = el('div', undefined, 'week-meter');
    const rail = el('div', undefined, 'rail');
    rail.setAttribute('aria-hidden', 'true');
    for (const step of week.steps) rail.append(el('span'));
    const progress = progressMeter('Week progress', week.steps);
    progress.classList.add('sr-only');
    const caption = el('div', undefined, 'meter-caption');
    caption.append(tally, el('span', 'Up next', 'next-key'));
    meter.append(caption, progress, rail);
    const toggle = button('Hide completed', () => {
      settings.setStudySetting('hide-completed', !hideCompleted);
    });
    toggle.setAttribute('aria-controls', list.id);
    const jump = anchor('Continue ↓', '#' + week.id);
    jump.className = 'continue';
    tools.append(meter, toggle, jump);
    content.append(tools);
  }
  content.append(list);
  let currentGroup, previousGroup;
  const visible = week.items;
  for (const item of visible) {
    const group = item.group || 'Study material';
    if (group !== previousGroup) {
      currentGroup = topic(group);
      currentGroup.firstElementChild.dataset.number = String(list.childElementCount + 1).padStart(2, '0');
      previousGroup = group;
      list.append(currentGroup);
    }
    currentGroup.append(studyRow(item, week));
  }
  // Keep the section shortcuts in the same order as the visible lesson groups.
  const tools = byId('week-progress');
  if (tools && list.children.length > 1) {
    const picker = el('select', undefined, 'topic-picker');
    picker.setAttribute('aria-label', 'Jump to topic');
    picker.append(new Option('Jump to topic', ''));
    Array.from(list.children).forEach((group, index) => {
      const heading = group.querySelector('h3');
      picker.append(new Option(heading.dataset.number + ' · ' + heading.textContent, index));
    });
    picker.addEventListener('change', () => {
      if (!picker.value) return;
      const group = list.children[Number(picker.value)];
      picker.selectedIndex = 0;
      group.tabIndex = -1;
      group.focus({preventScroll:true});
      group.scrollIntoView({block:'start'});
    });
    tools.querySelector('button').before(picker);
  }
  const allDone = el('p', 'You’ve completed every item in this lesson list.', 'file-source');
  allDone.id = 'week-all-done';
  allDone.hidden = true;
  content.append(allDone);
  if (!visible.length) content.append(el('p', 'No study steps are listed here.', 'file-source'));
  updateWeekProgress();
  const exerciseFolder = (week.links || []).find(link => link.action === 'browse');
  if (exerciseFolder) content.append(supportingFiles(exerciseFolder));
  if (section.links.length && week.links?.length) {
    const files = el('details', undefined, 'assets');
    files.append(el('summary', 'Course files'), actions(section.links, section.title));
    content.append(files);
  }
  const index = units.indexOf(week);
  const navigation = el('div', undefined, 'navigation');
  const prev = el('span');
  const next = el('span');
  if (index > 0) prev.append(anchor('‹ ' + units[index - 1].title, '#' + units[index - 1].id));
  if (index + 1 < units.length) next.append(anchor('Next · ' + units[index + 1].title + ' ›', '#' + units[index + 1].id));
  navigation.append(prev, next);
  content.append(navigation);
  if (focusItem) byId('step-' + focusItem)?.classList.add('resume-target');
}

function fileRow(entry, showPath = false) {
  const row = el('div', undefined, 'row');
  const name = el('div');
  const label = entry.folder ? anchor(entry.name, '#exercise/' + entry.file) : el('span', entry.name, 'title');
  name.append(label);
  if (showPath) name.append(el('span', entry.program + ' / ' + entry.relative, 'asset-path'));
  const links = entry.folder ? [{label:'Browse folder', action:'browse', file:entry.file},
                                {label:'File manager', action:'open', file:entry.file}] :
    [{label:'Open', action:'open', file:entry.file, visitKey:entry.visitKey, markdown:entry.markdown},
     {label:'View or download', action:'view', file:entry.file, visitKey:entry.visitKey}];
  applyVisited(row, entry.visitKey);
  row.append(name, actions(links, entry.name, !entry.folder));
  return row;
}

function supportingFiles(folder) {
  const details = el('details', undefined, 'assets');
  const body = el('div', undefined, 'asset-list');
  details.append(el('summary', 'Supporting exercise files'), body);
  details.addEventListener('toggle', async () => {
    if (!details.open || body.childNodes.length) return;
    try {
      const data = await request('exercises/' + folder.file);
      body.append(...data.entries.map(entry => fileRow(entry)));
    } catch (error) {
      note(error.message, true);
    }
  });
  return details;
}

async function renderExercises(id, generation) {
  if (!id) {
    content.append(heading('', 'Exercise library', 'Browse the local notebooks, quizzes, lab code, model files, and datasets for each program.'));
    const group = topic('Exercise folders');
    const exerciseRoots = await request('exercises');
    if (generation !== viewGeneration) return;
    for (const program of exerciseRoots) {
      const row = el('div', undefined, 'row');
      const label = el('div');
      label.append(el('span', program.name, 'title'), el('span', program.count.toLocaleString() + ' files', 'asset-path'));
      row.append(label, actions([{label:'Browse exercises', action:'browse', file:program.file},
                                  {label:'File manager', action:'open', file:program.file}], program.name));
      group.append(row);
    }
    content.append(group);
    return;
  }
  const data = await request('exercises/' + id);
  if (generation !== viewGeneration) return;
  content.append(heading('Exercise library', data.title, '', [{label:'File manager', action:'open', file:Number(id)}]));
  const crumbs = el('p', undefined, 'file-source');
  crumbs.append(anchor('All exercises', '#exercises'));
  for (const crumb of data.crumbs) if (crumb.file !== Number(id)) {
    crumbs.append(' / ', anchor(crumb.name, '#exercise/' + crumb.file));
  }
  content.append(crumbs);
  const group = topic('Files in this folder');
  if (!data.entries.length) group.append(el('div', 'This folder is empty.', 'row'));
  else group.append(...data.entries.map(entry => fileRow(entry)));
  content.append(group);
}

async function renderProgress() {
  const cover = heading('Study history', 'Progress');
  cover.classList.add('cover');
  content.append(cover);

  const overview = topic('Overall progress');
  const summary = el('div', undefined, 'progress-summary');
  const total = studySteps.size;
  if (canSave && total) {
    const done = completed.size;
    const percent = done === total ? 100 : Math.floor(100 * done / total);
    const label = el('div', undefined, 'progress-summary-label');
    label.append(el('strong', done && !percent ? '<1%' : percent.toLocaleString() + '%'),
      el('span', done.toLocaleString() + ' of ' + total.toLocaleString() + ' items complete'));
    const meter = el('progress', undefined, 'course-completion');
    meter.max = total;
    meter.value = done;
    meter.setAttribute('aria-label', 'Overall progress');
    summary.append(label, meter);
  } else {
    summary.textContent = canSave ? 'There are no trackable items in this library.' : 'Saved progress is unavailable.';
  }
  overview.append(summary);
  const timeline = el('div');
  content.append(overview, timeline);

  const group = topic('By course');
  for (const section of sections.values()) {
    const steps = section.steps;
    const week = lastWeekByCourse.get(section.id) || section.units[0];
    const row = week ? anchor('', '#' + week.id) : el('div');
    row.className = 'row progress-course-link';
    const lead = el('div', undefined, 'course-stat');
    const title = el('span', section.title, 'title');
    if (section.tier === 'optional') title.append(el('span', 'Optional', 'tag'));
    lead.append(title, progressMeter(section.title + ' progress', steps));
    row.append(lead, el('span', trackCount(steps) + '/' + steps.length + ' complete', 'file-source'));
    group.append(row);
  }
  content.append(group);

  const streaks = createStreakHistory();
  let historyData;
  showProgressActivity = (stats, error) => {
    if (error && !historyData) {
      const unavailable = topic('Completion history');
      unavailable.append(el('p', error.message, 'progress-summary'));
      timeline.replaceChildren(unavailable);
    }
    if (!stats) return;
    if (stats.pastStreaks) {
      streaks.update(stats);
      if (!streaks.panel.isConnected) overview.append(streaks.panel);
    }
    const signature = JSON.stringify([stats.days, stats.history, completed.size]);
    if (signature === historyData) return;
    historyData = signature;
    const range = timeline.dataset.range || timeline.querySelector('select')?.value;
    const offset = Number(timeline.dataset.offset) || 0;
    timeline.replaceChildren(createCompletionHistory(stats, completed.size, range, offset));
  };
  await refreshHeaderActivity();
}

const settings = createGuideSettings({request, el, button, whileOpening, programTitles, universe, syncAmbience, note,
  onHideCompleted(value) {
    hideCompleted = value;
    const tools = byId('week-progress');
    if (tools) delete tools.dataset.showItem;
    updateWeekProgress();
  },
  onStop() { serverStopped = true; },
  async flushWrites(forImport = false) {
    saveVisiblePosition();
    if (forImport) {
      importingData = true;
      clearTimeout(positionTimer);
    }
    await sidebarSave;
    await Promise.allSettled([...pendingWrites]);
  },
  finishImport(success) {
    if (success) {
      // Read the imported positions, preferences, and progress from the server.
      history.replaceState(null, '', location.pathname + location.search);
      location.reload();
    } else importingData = false;
  }
});

function updateSubsections() {
  const units = sections.get(searchCourse.value)?.units || [];
  searchUnit.replaceChildren(new Option('All subsections', ''),
    ...units.map(unit => new Option(unit.title, unit.id)));
  searchUnit.disabled = !units.length;
}

function clearSearch() {
  clearTimeout(searchTimer);
  search.value = '';
  for (const filter of filters) filter.value = '';
  updateSubsections();
}

function refreshSearch() {
  const hash = location.hash;
  const backToLesson = !search.value.trim() && filters.every(filter => !filter.value) && activeWeek &&
    !['#progress', '#server', '#exercises'].includes(hash) &&
    !hash.startsWith('#exercise/') && selectedPath(hash.slice(1)).week === activeWeek;
  const resume = backToLesson ? {item:activeItem, scroll:activeScroll} : undefined;
  render({move:true, resume});
}

function matchesStatus(item) {
  return !searchCompletion.value || (item.id && completed.has(item.id) === (searchCompletion.value === 'done'));
}

function fileScopes(course, unit) {
  if (!course) return null;
  const folders = links => links.filter(link => link.action === 'browse').map(link => link.file);
  if (unit) return folders(unit.links || []);
  const byUnit = course.units.flatMap(week => folders(week.links || []));
  return byUnit.length ? byUnit : folders(course.links);
}

async function renderSearch(term, generation) {
  content.append(heading('', 'Search results'));
  const words = term ? term.toLowerCase().split(/\s+/) : [];
  const matches = value => words.every(word => value.toLowerCase().includes(word));
  const course = sections.get(searchCourse.value);
  const unit = unitById.get(searchUnit.value);
  const type = searchKind.value;
  let studyHits = 0;
  const candidates = unit ? [unit] : course?.units || units;
  if (type !== 'file') for (const week of candidates) {
    const found = week.items.filter(item => (!type || item.kind === type) && matchesStatus(item) &&
      matches([week.section.title, week.title, item.kind, item.title, item.group, item.note].join(' ')));
    if (!found.length) continue;
    const group = topic('');
    group.firstElementChild.append(anchor(week.section.title + ' · ' + week.title, '#' + week.id));
    group.append(...found.map(item => studyRow(item, week)));
    content.append(group);
    studyHits += found.length;
  }
  if (!searchCompletion.value && (type === 'file' || (!type && term))) {
    exerciseIndex ||= request('exercises/index').catch(error => { exerciseIndex = undefined; throw error; });
    const index = await exerciseIndex;
    if (generation !== viewGeneration) return;
    const folders = fileScopes(course, unit);
    const indexedSteps = new Set(candidates.flatMap(week => week.items.flatMap(item =>
      item.links.map(link => link.file))));
    const files = index.filter(entry => (!folders || entry.ancestors.some(id => folders.includes(id)) ||
      indexedSteps.has(entry.file)) && matches(entry.program + ' ' + entry.relative));
    if (files.length) {
      const group = topic('Exercise files · ' + files.length.toLocaleString());
      group.append(...files.slice(0, 120).map(entry => fileRow(entry, true)));
      if (files.length > 120) group.append(el('div', 'Showing the first 120 matches. Add a course, week, or filename to narrow the results.', 'row'));
      content.append(group);
      return;
    }
  }
  if (!studyHits) content.append(el('p', 'No matching material found.', 'file-source'));
}

function markNavigation(week, page) {
  if (week) {
    activeWeek = week;
    lastWeekByCourse.set(week.section.id, week);
  }
  for (const [id, block] of courseBlocks) block.trigger.toggleAttribute('data-active', id === week?.section.id);
  for (const [id, block] of programBlocks) block.trigger.toggleAttribute('data-active', id === week?.section.program);
  for (const link of document.querySelectorAll('.guide-nav a, #weeks a')) {
    const current = link.closest('.guide-nav') ? link.hash === '#' + page : week && link.hash === '#' + week.id;
    if (current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

async function render({move = false, preserveMobile = false, resume} = {}) {
  const generation = ++viewGeneration;
  const hash = location.hash.slice(1);
  const exercise = hash.match(/^exercise\/(\d+)$/);
  const exercisePage = Boolean(exercise || hash === 'exercises');
  const page = exercisePage ? 'exercises' : hash === 'progress' ? 'progress' : 'map';
  const term = search.value.trim();
  const filterCount = filters.filter(filter => filter.value).length;
  const count = byId('filter-count');
  count.textContent = filterCount;
  count.hidden = !filterCount;
  const searching = (term || filterCount) && !serverStopped;
  const {week, item} = selectedPath(hash);
  let target = item;
  studyView = page === 'map' && !searching && Boolean(week);
  if (studyView) {
    if (move || week !== activeWeek || item) activeItem = item;
    if (resume) activeItem = resume.item;
    if ((move || resume || !activeWeek) && !preserveMobile) openBranch(week.section);
    target = activeItem;
  }
  content.replaceChildren();
  showProgressActivity = undefined;
  markNavigation(studyView ? week : null, page);
  try {
    if (searching) await renderSearch(term, generation);
    else if (exercisePage) await renderExercises(exercise?.[1], generation);
    else if (page === 'progress') await renderProgress();
    else if (week) renderWeek(week, target);
  } catch (error) {
    if (generation === viewGeneration) content.append(el('p', error.message, 'file-source'));
  }
  if (generation !== viewGeneration) return;
  if (studyView && resume?.scroll != null) moveStudyPane(resume.scroll);
  else if ((resume || move) && target && studyView) {
    const row = byId('step-' + target);
    if (row) {
      row.scrollIntoView({block:'center'});
      if (move && document.activeElement === document.body) {
        row.tabIndex = -1;
        row.focus({preventScroll:true});
      }
    }
  }
  else if (move && !(mobileView.matches && preserveMobile)) moveStudyPane(0);
  if (move && studyView) {
    if (mobileView.matches && preserveMobile) saveStudyPosition(week, activeItem, 0);
    else saveVisiblePosition();
  }
  if (hash === 'server') {
    history.replaceState(null, '', '#map');
    settings.open('data');
  }
}

function accordion(id, label, extra, className, toggle) {
  const node = el('section', undefined, className);
  const trigger = button('', toggle, 'nav-node');
  const arrow = el('span', undefined, 'nav-arrow');
  arrow.setAttribute('aria-hidden', 'true');
  trigger.append(el('span', label, 'nav-label'));
  if (extra) trigger.append(el('span', extra, 'nav-optional'));
  trigger.append(arrow);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'panel-' + id);
  const panel = el('div', undefined, 'nav-panel');
  panel.id = 'panel-' + id;
  panel.inert = true;
  const body = el('div');
  panel.append(body);
  node.append(trigger, panel);
  return {node, trigger, panel, body};
}

function openBranch(section) {
  for (const [id, block] of programBlocks) expand(block, id === section.program);
  for (const [id, block] of courseBlocks) expand(block, id === section.id);
}

function expand(block, opened) {
  block.trigger.setAttribute('aria-expanded', String(opened));
  block.panel.toggleAttribute('data-open', opened);
  block.panel.inert = !opened;
}

function toggleProgram(id) {
  const opened = programBlocks.get(id).panel.inert;
  for (const [key, block] of programBlocks) expand(block, opened && id === key);
  for (const block of courseBlocks.values()) expand(block, false);
}

function toggleCourse(section) {
  const opened = courseBlocks.get(section.id).panel.inert;
  for (const [id, block] of courseBlocks) expand(block, opened && id === section.id);
  if (!opened) return;
  const week = lastWeekByCourse.get(section.id) || section.units[0];
  if (week && (week !== activeWeek || !studyView)) navigate('#' + week.id, {preserveMobile:true});
}

function buildNav(data) {
  for (const section of data.sections) {
    const program = section.id.split('-')[0];
    section.program = program;
    if (!programBlocks.has(program)) {
      const block = accordion(program, programTitles[program], program === 'mit' ? 'Optional' : '',
                              'nav-program', () => toggleProgram(program));
      block.trigger.prepend(icon('program'));
      nav.append(block.node);
      programBlocks.set(program, block);
    }
    const number = /^(?:ml|dl)-(\d+)$/.exec(section.id)?.[1];
    const label = program === 'fast' ? 'Part ' + section.id.at(-1) + section.title.slice('fast.ai'.length) :
      program === 'mit' ? 'Introduction to Deep Learning' : section.title;
    const block = accordion(section.id + '-course', label, section.tier === 'optional' && program !== 'mit' ? 'Optional' : '',
                            'nav-course', () => toggleCourse(section));
    const caption = el('span', undefined, 'nav-course-caption');
    if (number) block.trigger.prepend(el('span', number, 'nav-course-number'));
    const name = block.trigger.querySelector('.nav-label');
    name.replaceWith(caption);
    block.stats = el('span', undefined, 'nav-course-progress');
    block.progress = el('progress');
    block.progress.setAttribute('aria-label', label + ' progress');
    block.count = el('span');
    block.stats.append(block.progress, block.count);
    caption.append(name, block.stats);
    courseBlocks.set(section.id, block);
    programBlocks.get(program).body.append(block.node);
    section.steps = [];
    section.units.forEach((week, index) => {
      week.id = section.id + '/w' + (index + 1);
      week.section = section;
      week.steps = [];
      units.push(week);
      unitById.set(week.id, week);
      for (const item of week.items) if (item.id) {
        const step = {week, item};
        studySteps.set(item.id, step);
        section.steps.push(step);
        week.steps.push(step);
      }
      const info = weekLabel(week);
      const link = anchor('', '#' + week.id);
      link.className = 'nav-week';
      link.setAttribute('aria-label', week.title);
      if (info.number) link.append(el('span', (info.type === 'Lab' ? 'Lab' : info.type[0]) + info.number, 'nav-week-number'));
      link.append(el('span', info.title));
      block.body.append(link);
    });
    sections.set(section.id, section);
  }
}

function navigate(hash, {preserveMobile = false} = {}) {
  saveVisiblePosition();
  const resume = hash === '#map' && activeWeek ? {item:activeItem, scroll:activeScroll} : undefined;
  clearSearch();
  showSearch(false, false);
  if (hash !== location.hash) history.pushState(null, '', hash);
  return render({move:true, preserveMobile, resume});
}

// Dismiss transient controls without interfering with clicks inside their panels.
function closeMenus(inside) {
  for (const menu of document.querySelectorAll('.file-actions[open], #search-filters[open]')) {
    if (!menu.contains(inside)) menu.open = false;
  }
}
document.addEventListener('pointerdown', event => closeMenus(event.target), true);
document.addEventListener('focusin', event => closeMenus(event.target));
document.addEventListener('scroll', event => {
  if (event.target === document || event.target === nav || event.target === studyPane) closeMenus();
}, {capture:true, passive:true});
window.addEventListener('resize', () => closeMenus());
window.addEventListener('blur', () => closeMenus());
document.addEventListener('toggle', event => {
  const menu = event.target;
  if (!menu.open || !menu.matches('.file-actions')) return;
  const panel = menu.querySelector('.file-menu');
  menu.classList.remove('above');
  const rect = panel.getBoundingClientRect();
  menu.classList.toggle('above', rect.bottom > innerHeight - 8 && rect.top > innerHeight/2);
}, true);

document.addEventListener('click', event => {
  if (!searchForm.hidden && !event.target.closest('#global-search, #search-toggle')) showSearch(false, false);
  const link = event.target.closest('a[data-route]');
  if (!link || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  nav.classList.remove('expanded');
  byId('toggle').setAttribute('aria-expanded', 'false');
  if (mobileView.matches && nav.contains(link)) content.focus({preventScroll:true});
  navigate(link.hash);
});
searchToggle.addEventListener('click', () => showSearch(searchForm.hidden));
byId('toggle').addEventListener('click', () => {
  byId('toggle').setAttribute('aria-expanded', nav.classList.toggle('expanded'));
});
search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(refreshSearch, 130);
});
byId('global-search').addEventListener('submit', event => {
  event.preventDefault();
  clearTimeout(searchTimer);
  byId('search-filters').open = false;
  refreshSearch();
});
for (const filter of filters) filter.addEventListener('change', () => {
  if (filter === searchCourse) updateSubsections();
  refreshSearch();
});
byId('clear-filters').addEventListener('click', () => {
  for (const filter of filters) filter.value = '';
  updateSubsections();
  refreshSearch();
});
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') || document.documentElement.classList.contains('immersive')) return;
  if (event.key === 'Escape' && document.querySelector('.file-actions[open]')) {
    const menu = document.querySelector('.file-actions[open]');
    menu.open = false;
    menu.querySelector('summary').focus({preventScroll:true});
    return;
  }
  if (event.key === 'Escape' && !searchForm.hidden) {
    if (byId('search-filters').open) byId('search-filters').open = false;
    else showSearch(false);
  }
  if (event.key === '/' &&
      !event.target.closest('input, select, textarea, [contenteditable]') && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    showSearch(true);
  }
});
studyPane.addEventListener('scroll', schedulePositionSave, {passive:true});
window.addEventListener('scroll', schedulePositionSave, {passive:true});
window.addEventListener('pagehide', saveVisiblePosition);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveVisiblePosition();
});
history.scrollRestoration = 'manual';
window.addEventListener('hashchange', () => {
  clearSearch();
  render({move:true});
});

if (location.protocol === 'file:') {
  content.replaceChildren(heading('', 'Open from the terminal',
    'Start MLP from your terminal or launcher.'));
  search.closest('.searchbar').hidden = true;
  document.querySelector('.guide-nav').hidden = true;
  if (sidebarResize) sidebarResize.hidden = true;
  document.querySelector('.header-tools').hidden = true;
  document.querySelector('.layout').classList.add('static-file');
  byId('toggle').hidden = true;
  nav.hidden = true;
} else request('library').then(async data => {
  canSave = Array.isArray(data.completed);
  completed = new Set(data.completed || []);
  settings.initialize(data.resume, data.storage, canSave);
  if (data.resume.sidebarWidth) layout.style.setProperty('--sidebar-width', data.resume.sidebarWidth + 'px');
  syncSidebarRange();
  buildNav(data);
  for (const section of sections.values()) searchCourse.append(new Option(section.title, section.id));
  for (const [kind, [, label]] of Object.entries(kinds)) searchKind.append(new Option(label, kind));
  searchKind.append(new Option('Supporting file', 'file'));
  videoPositions = data.resume.videos;
  visitedFiles = new Set(data.resume.visited);
  activeWeek = unitById.get(data.resume.week);
  if (activeWeek) {
    lastWeekByCourse.set(activeWeek.section.id, activeWeek);
    activeScroll = data.resume.scroll;
    lastSavedPosition = [activeWeek.id, data.resume.item || '-', data.resume.scroll ?? '-'].join('/');
  }
  updateProgress();
  const resume = activeWeek && ['', '#map', '#server'].includes(location.hash) ? data.resume : undefined;
  await render({resume, move:!resume && Boolean(location.hash)});
  window.focus();
  if (document.activeElement === document.body) content.focus({preventScroll:true});
  if (canSave) {
    if (!showProgressActivity) refreshHeaderActivity();
    scheduleStudyDay();
  }
  window.addEventListener('focus', refreshHeaderActivity);
}).catch(error => {
  content.textContent = error.message;
});
