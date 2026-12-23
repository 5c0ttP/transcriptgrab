'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { TranscriptCopier } = require('../extension/transcript.js');

class Element {
  constructor(tag, attributes = {}, text = '') {
    this.tagName = tag.toLowerCase();
    this.attributes = { ...attributes };
    this.ownText = text;
    this.children = [];
    this.parentElement = null;
    this.clicks = 0;
    this.onClick = null;
    this.style = {};
  }

  append(...children) {
    for (const child of children) {
      child.parentElement = this;
      this.children.push(child);
    }
    return this;
  }

  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }

  get textContent() {
    return this.ownText + this.children.map(child => child.textContent).join('');
  }

  get hidden() {
    return this.hasAttribute('hidden');
  }

  getAttribute(name) {
    return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null;
  }

  hasAttribute(name) {
    return Object.hasOwn(this.attributes, name);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  click() {
    this.clicks++;
    this.onClick?.();
  }

  matches(selector) {
    return selector.split(',').some(group => matchesGroup(this, group.trim()));
  }

  closest(selector) {
    for (let node = this; node; node = node.parentElement) {
      if (node.matches(selector)) return node;
    }
    return null;
  }

  querySelectorAll(selector) {
    const result = [];
    const visit = node => {
      for (const child of node.children) {
        if (child.matches(selector)) result.push(child);
        visit(child);
      }
    };
    visit(this);
    return result;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function matchesGroup(node, selector) {
  const parts = selector.split(/\s+/);
  if (!matchesPart(node, parts.pop())) return false;
  let ancestor = node.parentElement;
  for (let i = parts.length - 1; i >= 0; i--) {
    while (ancestor && !matchesPart(ancestor, parts[i])) ancestor = ancestor.parentElement;
    if (!ancestor) return false;
    ancestor = ancestor.parentElement;
  }
  return true;
}

function matchesPart(node, selector) {
  const tag = selector.match(/^[\w-]+/);
  if (tag && node.tagName !== tag[0]) return false;
  for (const [, id] of selector.matchAll(/#([\w-]+)/g)) {
    if (node.getAttribute('id') !== id) return false;
  }
  for (const [, className] of selector.matchAll(/\.([\w-]+)/g)) {
    if (!(node.getAttribute('class') ?? '').split(/\s+/).includes(className)) return false;
  }
  for (const [, name, value] of selector.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) {
    if (!node.hasAttribute(name)) return false;
    if (value !== undefined && node.getAttribute(name) !== value) return false;
  }
  return true;
}

const el = (tag, attrs, text) => new Element(tag, attrs, text);

function watchPage(id = 'videoA') {
  const document = el('document');
  const flexy = el('ytd-watch-flexy', { 'video-id': id });
  const location = { href: `https://www.youtube.com/watch?v=${id}` };
  document.append(flexy);
  return { document, flexy, location };
}

function modernSegment(text, time = '0:00', chapter = '') {
  return el('ytd-transcript-segment-renderer').append(
    el('div', { class: 'segment-timestamp' }, time),
    el('yt-formatted-string', { class: 'segment-text' }, text),
    el('div', { class: 'chapter-title' }, chapter)
  );
}

function openPanel(page, segments = []) {
  const panel = el('ytd-engagement-panel-section-list-renderer', {
    'target-id': 'engagement-panel-searchable-transcript',
    visibility: 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED'
  });
  const close = el('button', { 'aria-label': 'Close' });
  const renderer = el('ytd-transcript-renderer').append(...segments);
  panel.append(close, renderer);
  page.flexy.append(panel);
  close.onClick = () => panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN');
  return { panel, renderer, close };
}

function closedDescription(page, segments = []) {
  const { panel, renderer, close } = openPanel(page, segments);
  panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN');
  const description = el('ytd-watch-metadata');
  const expand = el('button', { id: 'expand' }, '...more');
  const collapse = el('button', { id: 'collapse', hidden: '' }, 'Show less');
  const section = el('ytd-video-description-transcript-section-renderer', { hidden: '' });
  const show = el('button', {}, 'Show transcript');
  section.append(show);
  description.append(expand, collapse, section);
  page.flexy.append(description);
  expand.onClick = () => {
    section.removeAttribute('hidden');
    expand.setAttribute('hidden', '');
    collapse.removeAttribute('hidden');
  };
  collapse.onClick = () => {
    section.setAttribute('hidden', '');
    collapse.setAttribute('hidden', '');
    expand.removeAttribute('hidden');
  };
  show.onClick = () => panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
  return { panel, renderer, close, expand, collapse, section, show };
}

function liveSegment(text, time = '0:00') {
  return el('transcript-segment-view-model').append(
    el('div', { class: 'ytwTranscriptSegmentViewModelTimestamp' }, time),
    el('div', { class: 'ytwTranscriptSegmentViewModelTimestampA11yLabel' }, '0 seconds'),
    el('span', { class: 'ytAttributedStringHost', role: 'text' }, text)
  );
}

function livePanel(page, segments = []) {
  const panel = el('ytd-engagement-panel-section-list-renderer', {
    visibility: 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED'
  });
  const close = el('button', { 'aria-label': 'Close' });
  const header = el('ytd-engagement-panel-title-header-renderer').append(close);
  const content = el('div', { id: 'content' }).append(...segments);
  panel.append(header, content);
  page.flexy.append(panel);
  close.onClick = () => panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN');
  return { panel, content, close };
}

function options(page, sleep = async () => {}) {
  return { document: page.document, location: page.location, sleep, timeoutMs: 1400, pollMs: 100 };
}

test('rejects a non-watch page without opening a transcript', async () => {
  const page = watchPage();
  page.location.href = 'https://www.youtube.com/results?search_query=test';
  const result = await TranscriptCopier.capture(options(page));
  assert.deepEqual(result, { ok: false, code: 'NOT_VIDEO' });
});

test('rejects a URL and rendered video mismatch before reading stale segments', async () => {
  const page = watchPage('oldVideo');
  page.location.href = 'https://www.youtube.com/watch?v=newVideo';
  const { close } = openPanel(page, [modernSegment('Old transcript')]);
  const result = await TranscriptCopier.capture(options(page));
  assert.deepEqual(result, { ok: false, code: 'NAVIGATED' });
  assert.equal(close.clicks, 0);
});

test('rejects a different video from the one selected in the popup', async () => {
  const page = watchPage('newVideo');
  const { close } = openPanel(page, [modernSegment('Different transcript')]);
  const result = await TranscriptCopier.capture({ ...options(page), expectedVideoId: 'oldVideo' });
  assert.deepEqual(result, { ok: false, code: 'NAVIGATED' });
  assert.equal(close.clicks, 0);
});

test('reads only modern segment text from an already open panel', async () => {
  const page = watchPage();
  const { close } = openPanel(page, [
    modernSegment('  First   line  ', '0:01', 'Chapter one'),
    modernSegment('Second\n line', '0:04', 'Chapter two')
  ]);
  const result = await TranscriptCopier.capture(options(page));
  assert.deepEqual(result, { ok: true, text: 'First line\nSecond line', timestampedText: '[0:01] First line\n[0:04] Second line', count: 2 });
  assert.equal(close.clicks, 0);
});

test('retains each visible timestamp alongside its spoken segment', async () => {
  const page = watchPage();
  openPanel(page, [modernSegment('First line', '0:01'), modernSegment('Second line', '1:04')]);
  const result = await TranscriptCopier.capture(options(page));
  assert.equal(result.timestampedText, '[0:01] First line\n[1:04] Second line');
});

test('reads current view-model lines from an untargeted panel without timestamps', async () => {
  const page = watchPage();
  const { close } = livePanel(page, [
    liveSegment('One   spoken line', '0:00'),
    liveSegment('Second spoken line', '0:04')
  ]);
  const result = await TranscriptCopier.capture(options(page));
  assert.deepEqual(result, { ok: true, text: 'One spoken line\nSecond spoken line', timestampedText: '[0:00] One spoken line\n[0:04] Second spoken line', count: 2 });
  assert.equal(close.clicks, 0);
});

test('opens current view-model transcript from a collapsed description and restores both controls', async () => {
  const page = watchPage();
  const { panel, close } = livePanel(page, [liveSegment('Live text')]);
  panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN');
  const description = el('ytd-watch-metadata');
  const expand = el('button', { id: 'expand' }, '...more');
  const collapse = el('button', { id: 'collapse', hidden: '' }, 'Show less');
  const section = el('ytd-video-description-transcript-section-renderer', { hidden: '' });
  const show = el('button', {}, 'Show transcript');
  section.append(show);
  description.append(expand, collapse, section);
  page.flexy.append(description);
  expand.onClick = () => {
    expand.setAttribute('hidden', '');
    collapse.removeAttribute('hidden');
    section.removeAttribute('hidden');
  };
  collapse.onClick = () => {
    collapse.setAttribute('hidden', '');
    expand.removeAttribute('hidden');
    section.setAttribute('hidden', '');
  };
  show.onClick = () => panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
  const result = await TranscriptCopier.capture(options(page));
  assert.deepEqual(result, { ok: true, text: 'Live text', timestampedText: '[0:00] Live text', count: 1 });
  assert.equal(expand.clicks, 1);
  assert.equal(show.clicks, 1);
  assert.equal(close.clicks, 1);
  assert.equal(collapse.clicks, 1);
});

test('expands a collapsed description and waits for every segment and continuation', async () => {
  const page = watchPage();
  const { renderer, close, expand, collapse, show } = closedDescription(page);
  const loader = el('yt-spinner', { active: '' });
  const continuation = el('ytd-continuation-item-renderer');
  renderer.append(modernSegment('First'), loader, continuation);
  let polls = 0;
  const sleep = async () => {
    polls++;
    if (polls === 2) renderer.append(modernSegment('Second'));
    if (polls === 4) loader.remove();
    if (polls === 6) continuation.remove();
  };
  const result = await TranscriptCopier.capture(options(page, sleep));
  assert.deepEqual(result, { ok: true, text: 'First\nSecond', timestampedText: '[0:00] First\n[0:00] Second', count: 2 });
  assert.equal(expand.clicks, 1);
  assert.equal(show.clicks, 1);
  assert.equal(close.clicks, 1);
  assert.equal(collapse.clicks, 1);
  assert.ok(polls >= 6);
});

test('reads legacy cues without timestamps or chapter text', async () => {
  const page = watchPage();
  const panel = openPanel(page).panel;
  const legacy = el('ytd-transcript-body-renderer').append(
    el('div', { class: 'cue-group' }).append(
      el('span', { class: 'timestamp' }, '0:00'),
      el('div', { class: 'cue' }, 'Legacy  first'),
      el('div', { class: 'chapter-title' }, 'Intro')
    ),
    el('div', { class: 'cue-group' }).append(
      el('span', { class: 'timestamp' }, '0:04'),
      el('div', { class: 'cue' }, 'second line')
    )
  );
  panel.append(legacy);
  const result = await TranscriptCopier.capture(options(page));
  assert.deepEqual(result, { ok: true, text: 'Legacy first\nsecond line', timestampedText: '[0:00] Legacy first\n[0:04] second line', count: 2 });
});

test('does not copy a partial transcript while a loader remains', async () => {
  const page = watchPage();
  const { renderer, close } = closedDescription(page, [modernSegment('Only first')]);
  renderer.append(el('yt-spinner', { active: '' }));
  const result = await TranscriptCopier.capture({ ...options(page), timeoutMs: 400 });
  assert.deepEqual(result, { ok: false, code: 'INCOMPLETE' });
  assert.equal(close.clicks, 1);
});

test('returns unavailable when no transcript control exists after expanding', async () => {
  const page = watchPage();
  const expand = el('button', { id: 'expand' }, '...more');
  page.flexy.append(el('ytd-watch-metadata').append(expand));
  const result = await TranscriptCopier.capture(options(page));
  assert.deepEqual(result, { ok: false, code: 'UNAVAILABLE' });
  assert.equal(expand.clicks, 1);
});

test('reports navigation during loading and restores only the panel it opened', async () => {
  const page = watchPage();
  const { close } = closedDescription(page, [modernSegment('Previous video')]);
  const sleep = async () => { page.location.href = 'https://www.youtube.com/watch?v=videoB'; };
  const result = await TranscriptCopier.capture(options(page, sleep));
  assert.deepEqual(result, { ok: false, code: 'NAVIGATED' });
  assert.equal(close.clicks, 1);
});

test('never closes the next video panel after navigation', async () => {
  const page = watchPage();
  const old = closedDescription(page, [modernSegment('Previous video')]);
  const sleep = async () => {
    old.panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN');
    page.location.href = 'https://www.youtube.com/watch?v=videoB';
    page.flexy.setAttribute('video-id', 'videoB');
    livePanel(page, [liveSegment('Next video')]);
  };
  const result = await TranscriptCopier.capture(options(page, sleep));
  assert.deepEqual(result, { ok: false, code: 'NAVIGATED' });
  assert.equal(page.document.querySelector('ytd-engagement-panel-title-header-renderer button').clicks, 0);
});

test('reports a panel that never opens as a load failure', async () => {
  const page = watchPage();
  const { show, close } = closedDescription(page);
  show.onClick = null;
  const result = await TranscriptCopier.capture({ ...options(page), timeoutMs: 400 });
  assert.deepEqual(result, { ok: false, code: 'LOAD_FAILED' });
  assert.equal(show.clicks, 1);
  assert.equal(close.clicks, 0);
});

test('copy only returns the timestamped payload and count', async () => {
  const page = watchPage();
  livePanel(page, [liveSegment('Hello', '0:01')]);
  const result = await TranscriptCopier.capture({ ...options(page), timestampedOnly: true });
  assert.deepEqual(result, { ok: true, count: 1, timestampedText: '[0:01] Hello' });
});

test('unrelated links do not open when their title mentions Show transcript', async () => {
  const page = watchPage();
  const link = el('a', {}, 'Show transcript');
  page.flexy.append(link);
  await TranscriptCopier.capture(options(page));
  assert.equal(link.clicks, 0);
});
