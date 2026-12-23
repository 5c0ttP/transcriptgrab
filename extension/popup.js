'use strict';

function watchVideoId(urlText) {
  try {
    const url = new URL(urlText);
    if (url.protocol !== 'https:' ||
      !['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname) ||
      url.pathname !== '/watch') return null;
    return url.searchParams.get('v') || null;
  } catch {
    return null;
  }
}

// Only the two extension pages share this one-use channel. No transcript in the URL.
async function openEditor(browser, draft) {
  const id = crypto.randomUUID();
  const channel = new BroadcastChannel(id);
  let timer;
  try {
    const received = new Promise(resolve => {
      channel.onmessage = ({ data }) => {
        if (data === 'ready') channel.postMessage(draft);
        if (data === 'received') resolve(true);
      };
      timer = setTimeout(() => resolve(false), 10000);
    });
    const tab = await browser.tabs.create({ active: false, url: browser.runtime.getURL('editor.html#' + id) });
    if (!await received) throw new Error('Editor unavailable');
    await browser.tabs.update(tab.id, { active: true });
  } finally {
    clearTimeout(timer);
    channel.close();
  }
}

const downloadFile = typeof module !== 'undefined' ? require('./export.js') : window.saveTranscript;

async function run({ browser, clipboard, doc, mode }) {
  const status = doc.getElementById('status');
  const detail = doc.getElementById('detail');
  const show = (state, title, explanation) => {
    status.dataset.state = state;
    status.textContent = title;
    detail.textContent = explanation;
  };
  const download = mode === 'download' || mode === 'txt';
  const timestamps = doc.getElementById('timestamps').checked;
  const format = mode === 'txt' ? 'txt' : 'md';
  show('working', 'Reading transcript', 'Keep this popup open while it loads.');
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    const videoId = watchVideoId(tab?.url);
    if (!tab?.id || !videoId) {
      show('error', 'Open a YouTube video first', 'Go to a video watch page, then click this icon.');
      return;
    }

    await browser.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['transcript.js'],
    });
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: (expectedVideoId, includeMetadata, timed) => globalThis.TranscriptCopier.capture({
        expectedVideoId, includeMetadata, timestampedOnly: timed, plainOnly: !timed,
      }),
      args: [videoId, mode !== 'copy', timestamps],
    });
    const result = injection?.result;
    if (!result?.ok) {
      if (result?.code === 'NAVIGATED') {
        show('error', 'The video changed', 'Return to the video you want, then try again.');
      } else if (result?.code === 'INCOMPLETE' || result?.code === 'LOAD_FAILED') {
        show('error', 'Transcript did not finish loading', 'Wait a moment, then try again.');
      } else {
        show('error', 'Transcript unavailable', 'YouTube does not show a transcript for this video.');
      }
      return;
    }

    const text = timestamps ? result.timestampedText : result.text;
    if (!text) {
      show('error', 'Timestamps unavailable', 'Turn off Include timestamps and try again.');
      return;
    }

    const draft = {
      title: result.title || tab.title?.replace(/\s+- YouTube$/, '') || videoId,
      videoId, text,
      description: result.description || 'No description available.',
    };
    try {
      if (mode === 'edit') {
        await openEditor(browser, draft);
        return;
      }
      if (download) downloadFile(doc, draft, format);
      else await clipboard.writeText(text);
    } catch {
      show('error', { edit: 'Could not open editor', download: 'Download failed', copy: 'Copy failed' }[mode],
        'Keep this popup open and try again.');
      return;
    }
    show('success', download ? (format === 'md' ? 'Markdown download started' : 'Text download started') : 'Copied to clipboard',
      result.count + (timestamps ? ' timestamped' : '') + (result.count === 1 ? ' line' : ' lines'));
  } catch {
    show('error', 'Could not read the transcript', 'Reload the YouTube video and try again.');
  }
}

function initialize({ browser, clipboard, doc }) {
  const modes = ['copy', 'edit', 'download', 'txt'];
  const allButtons = modes.map(id => doc.getElementById(id));
  const controls = [...allButtons, doc.getElementById('timestamps')];
  doc.getElementById('timestamps').addEventListener('change', () => {
    doc.getElementById('status').textContent = '';
    doc.getElementById('detail').textContent = '';
  });
  let busy = false;
  const exportWith = async mode => {
    if (busy) return;
    busy = true;
    controls.forEach(button => { button.disabled = true; });
    try {
      await run({ browser, clipboard, doc, mode });
    } finally {
      busy = false;
      controls.forEach(button => { button.disabled = false; });
    }
  };
  modes.forEach((mode, index) => {
    allButtons[index].addEventListener('click', () => exportWith(mode));
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { run, initialize };
}

if (typeof window !== 'undefined' && typeof chrome !== 'undefined') {
  initialize({ browser: chrome, clipboard: navigator.clipboard, doc: document });
}
