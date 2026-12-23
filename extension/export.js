'use strict';

// Treat video-supplied markup as text, including remote images and HTML.
function markdownText(value) {
  return value.replace(/[\\!<>\[\]_*~|#\x60&]/g, '\\$&');
}

function saveTranscript(doc, { title, videoId, description, text }, format) {
  const url = 'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId);
  const content = format === "txt" ? text : '# ' + markdownText(title) + '\n\nVideo URL: <' + url + '>\n\n' +
    '## Description\n\n' + markdownText(description) + '\n\n## Transcript\n\n' +
    text.split('\n').map(line => {
      const prefix = line.match(/^\[\d+(?::\d{2}){1,2}\] /)?.[0] || '';
      return prefix + markdownText(line.slice(prefix.length));
    }).join('  \n') + '\n';
  const stem = Array.from(title.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim())
    .slice(0, 90).join('').trim() || 'Transcript';
  const link = doc.createElement('a');
  link.download = stem + ' (' + videoId.replace(/[^a-zA-Z0-9_-]/g, '_') + ').' + format;
  link.href = URL.createObjectURL(new Blob([content], { type: format === 'txt' ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8' }));
  try {
    link.click();
  } finally {
    const objectUrl = link.href;
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

if (typeof module !== 'undefined') module.exports = saveTranscript;
