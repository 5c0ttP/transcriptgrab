const test = require('node:test');
const assert = require('node:assert/strict');
const { initialize } = require('../extension/popup.js');

function control() {
  const handlers = {};
  return {
    disabled: false, value: '', textContent: '', dataset: {},
    addEventListener(name, handler) { handlers[name] = handler; },
    click() { return handlers.click?.(); },
    input(value) { this.value = value; return handlers.input?.(); },
  };
}

function harness(result) {
  const elements = Object.fromEntries(
    ['status', 'detail', 'copy', 'edit', 'download', 'timestamps', 'txt', 'strip']
      .map(id => [id, control()]));
  elements.timestamps.checked = true;
  const copied = [];
  const calls = [];
  const browser = {
    tabs: { async query() { return [{ id: 7, title: 'Example lesson - YouTube', url: 'https://www.youtube.com/watch?v=abcdefghijk' }]; } },
    scripting: { async executeScript(options) { calls.push(options); return calls.length % 2 ? [] : [{ result }]; } },
  };
  return { elements, browser, copied, calls,
    doc: { getElementById(id) { return elements[id]; } },
    clipboard: { async writeText(text) { copied.push(text); } },
  };
}

const transcript = {
  ok: true, text: 'First line\nSecond line',
  timestampedText: '[0:01] First line\n[1:04] Second line', count: 2,
};

test('popup offers four actions and waits for a click', () => {
  const h = harness(transcript);
  initialize(h);
  const html = require('node:fs').readFileSync(require.resolve('../extension/popup.html'), 'utf8');
  assert.deepEqual([...html.matchAll(/<button id="([^"]+)"/g)].map(m => m[1]), ['copy', 'edit', 'download', 'txt']);
  assert.match(html, /id="timestamps" checked/);
  assert.equal(h.calls.length, 0);
  assert.equal(h.copied.length, 0);
  assert.deepEqual(require('../extension/manifest.json').permissions, ['activeTab', 'scripting', 'clipboardWrite']);
});

test('copy requests no metadata and prevents concurrent capture', async () => {
  const h = harness({ ...transcript, text: undefined });
  initialize(h);
  await Promise.all([h.elements.copy.click(), h.elements.download.click()]);
  assert.deepEqual(h.copied, [transcript.timestampedText]);
  assert.equal(h.calls.length, 2);
  assert.deepEqual(h.calls[1].args, ['abcdefghijk', false, true]);
});

test('download includes metadata and escapes video markup', async () => {
  const h = harness({ ...transcript, description: '![pixel](https://example.org) <img>' });
  let file;
  h.doc.createElement = () => ({ click() { file = require('node:buffer').resolveObjectURL(this.href); } });
  initialize(h);
  await h.elements.download.click();
  assert.deepEqual(h.calls[1].args, ['abcdefghijk', true, true]);
  const md = await file.text();
  assert.ok(md.startsWith('# Example lesson'));
  assert.ok(md.includes('[0:01] First line  \n[1:04] Second line'));
  assert.doesNotMatch(md, /!\[|<img>/);
  assert.equal(h.copied.length, 0);
});

test('timestamped copy reports missing timestamps without writing clipboard', async () => {
  const h = harness({ ...transcript, timestampedText: null });
  await initialize({ browser: h.browser, clipboard: h.clipboard, doc: h.doc });
  await h.elements.copy.click();
  assert.equal(h.copied.length, 0);
  assert.match(h.elements.status.textContent, /timestamps unavailable/i);
});

test('unavailable transcript leaves clipboard untouched', async () => {
  const h = harness({ ok: false, code: 'UNAVAILABLE' });
  await initialize({ browser: h.browser, clipboard: h.clipboard, doc: h.doc });
  await h.elements.copy.click();
  assert.equal(h.copied.length, 0);
  assert.match(h.elements.status.textContent, /unavailable/i);
});

test('clipboard failure is reported', async () => {
  const h = harness(transcript);
  h.clipboard.writeText = async () => { throw new Error('denied'); };
  await initialize({ browser: h.browser, clipboard: h.clipboard, doc: h.doc });
  await h.elements.copy.click();
  assert.match(h.elements.status.textContent, /copy failed/i);
});

test('non-video tab does not inject or copy', async () => {
  const h = harness(transcript);
  h.browser.tabs.query = async () => [{ id: 7, url: 'https://www.youtube.com/' }];
  await initialize({ browser: h.browser, clipboard: h.clipboard, doc: h.doc });
  await h.elements.copy.click();
  assert.equal(h.calls.length, 0);
  assert.equal(h.copied.length, 0);
  assert.match(h.elements.status.textContent, /YouTube video/i);
});

test('plain copy works even if the timestamps are missing', async () => {
  const h = harness({ ...transcript, timestampedText: null });
  h.elements.timestamps.checked = false;
  initialize(h);
  await h.elements.copy.click();
  assert.deepEqual(h.copied, [transcript.text]);
  assert.deepEqual(h.calls[1].args, ['abcdefghijk', false, false]);
});

for (const timed of [false, true]) {
  for (const format of ['md', 'txt']) {
    test('download ' + format + ', timestamps ' + timed, async () => {
      const h = harness(transcript);
      h.elements.timestamps.checked = timed;
      let file;
      h.doc.createElement = () => ({ click() {
        file = require('node:buffer').resolveObjectURL(this.href);
        assert.ok(this.download.endsWith('.' + format));
      } });
      initialize(h);
      await h.elements[format === 'txt' ? 'txt' : 'download'].click();
      const data = await file.text();
      const expected = timed ? transcript.timestampedText : transcript.text;
      if (format === 'txt') assert.equal(data, expected);
      else assert.ok(data.endsWith(expected.replace(/\n/g, '  \n') + '\n'));
    });
  }

  test('private handoff to editor, timestamps ' + timed, async () => {
    const h = harness(transcript);
    h.elements.timestamps.checked = timed;
    h.browser.runtime = { getURL: path => path };
    let draft, active;
    h.browser.tabs.create = async ({ url }) => {
      assert.match(url, /^editor.html#[0-9a-f-]+$/);
      const channel = new BroadcastChannel(url.split('#')[1]);
      channel.onmessage = ({data}) => {
        draft = data;
        channel.postMessage('received');
        channel.close();
      };
      channel.postMessage('ready');
      return { id: 9 };
    };
    h.browser.tabs.update = async id => { active = id; };
    initialize(h);
    await h.elements.edit.click();
    assert.equal(active, 9);
    assert.equal(draft.text, timed ? transcript.timestampedText : transcript.text);
    assert.deepEqual(h.copied, []);
  });
}

test('editor copies and downloads the revised text', async () => {
  const start = require('../extension/editor.js');
  const h = harness(transcript);
  for (const id of ['text', 'title', 'count']) h.elements[id] = control();
  h.doc.querySelector = () => h.elements.status;
  h.doc.defaultView = control();
  let saved;
  start(h.doc, { title: 'Lesson', text: 'Original', format: 'md' }, h.clipboard,
    (_, draft, format) => { saved = [draft.text, format]; });
  h.elements.text.input('Revised');
  await h.elements.copy.click();
  h.elements.txt.click();
  assert.deepEqual(h.copied, ['Revised']);
  assert.deepEqual(saved, ['Revised', 'txt']);
});

test('untimed Markdown treats embedded images and HTML as text', () => {
  const save = require('../extension/export.js');
  let blob;
  const doc = { createElement: () => ({ click() { blob = require('node:buffer').resolveObjectURL(this.href); } }) };
  save(doc, { title: 'Lesson', videoId: 'abc', description: '', text: '![image](url) <img>' }, 'md');
  return blob.text().then(md => assert.doesNotMatch(md, /!\[|<img>/));
});

test('removing timestamps preserves edits and can be undone until the next edit', () => {
  const h = harness(transcript);
  for (const id of ['text', 'title', 'count']) h.elements[id] = control();
  h.doc.querySelector = () => h.elements.status;
  h.doc.defaultView = control();
  require('../extension/editor.js')(h.doc, {title: 'Lesson', text: transcript.timestampedText}, h.clipboard);
  const {text, strip} = h.elements;
  text.input('[1:02:03] Revised [1:30] line\n[1:02:05] Next');
  const original = text.value;
  strip.click();
  assert.equal(text.value, 'Revised [1:30] line\nNext');
  strip.click();
  assert.equal(text.value, original);
  strip.click();
  text.input('New text');
  strip.click();
  assert.equal(text.value, 'New text');
});
