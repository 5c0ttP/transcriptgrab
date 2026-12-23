'use strict';

function startEditor(doc, draft, clipboard, save) {
  const text = doc.getElementById('text');
  const strip = doc.getElementById('strip');
  const plain = doc.getElementById('txt');
  const stamp = /^\[\d+(?::\d{2}){1,2}\] /gm;
  let snapshot = null;
  const status = doc.querySelector('[role=status]');
  const copy = doc.getElementById('copy');
  const download = doc.getElementById('download');
  const count = doc.getElementById('count');
  doc.getElementById('title').textContent = draft.title;
  doc.title = draft.title + ' - TranscriptGrab';
  text.value = draft.text;
  text.disabled = false;
  let edited = false;
  let timer;
  const update = () => {
    const words = text.value.replace(stamp, '').match(/\S+/g)?.length || 0;
    count.textContent = words.toLocaleString() + (words === 1 ? ' word' : ' words');
    copy.disabled = download.disabled = plain.disabled = !text.value.trim();
    strip.disabled = !snapshot && text.value.search(stamp) === -1;
    strip.textContent = snapshot ? 'Undo removal' : 'Remove timestamps';
  };
  update();
  strip.addEventListener('click', () => {
    const top = text.scrollTop;
    if (snapshot) {
      text.value = snapshot.value;
      edited = snapshot.edited;
      snapshot = null;
      status.textContent = edited ? 'Timestamps restored. Unsaved edits.' : 'Timestamps restored.';
    } else {
      const cleaned = text.value.replace(stamp, '');
      if (cleaned === text.value) return;
      snapshot = { value: text.value, edited };
      text.value = cleaned;
      edited = true;
      status.textContent = 'Timestamps removed. Undo before typing to restore them.';
    }
    text.scrollTop = top;
    update();
  });
  text.addEventListener('input', () => {
    snapshot = null;
    strip.disabled = true;
    strip.textContent = 'Remove timestamps';
    edited = true;
    status.textContent = 'Unsaved edits. Copy or download before closing.';
    clearTimeout(timer);
    timer = setTimeout(update, 120);
  });
  doc.defaultView.addEventListener('beforeunload', event => {
    if (edited) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  copy.addEventListener('click', async () => {
    const value = text.value;
    if (!value.trim()) return;
    try {
      await clipboard.writeText(value);
      if (value === text.value) {
        edited = false;
        status.textContent = 'Copied to clipboard.';
      }
    } catch { status.textContent = 'Copy failed. Select the text and copy manually.'; }
  });
  const exportFile = format => {
    if (!text.value.trim()) return;
    try {
      save(doc, { ...draft, text: text.value }, format);
      edited = false;
      status.textContent = 'Download started.';
    } catch { status.textContent = 'Download failed. Try copying instead.'; }
  };
  download.addEventListener('click', () => exportFile('md'));
  plain.addEventListener('click', () => exportFile('txt'));
}

if (typeof module !== 'undefined') module.exports = startEditor;
else {
  const id = location.hash.slice(1);
  const expired = () => {
    document.getElementById('title').textContent = 'No transcript received';
    document.querySelector('[role=status]').textContent = 'Open the editor again from the YouTube video.';
  };
  if (!id) expired();
  else {
    history.replaceState(null, '', location.pathname);
    const channel = new BroadcastChannel(id);
    const timer = setTimeout(() => { channel.close(); expired(); }, 10000);
    channel.onmessage = ({ data }) => {
      clearTimeout(timer);
      startEditor(document, data, navigator.clipboard, saveTranscript);
      channel.postMessage('received');
      channel.close();
    };
    channel.postMessage('ready');
  }
}
