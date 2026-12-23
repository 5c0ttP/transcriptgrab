# <img src="extension/icons/128.png" width="48" height="48" align="absmiddle" alt=""> TranscriptGrab for YouTube

TranscriptGrab is a free, open-source Chrome extension for copying and editing YouTube transcripts. Keep or remove timestamps, then save your work as Markdown or plain text. It runs locally in your browser without an API key or a build step.

## Install or update

[Download the source ZIP](https://github.com/5c0ttP/transcriptgrab/archive/refs/heads/main.zip) and extract it to a folder you plan to keep.

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `extension` folder containing `manifest.json`. If it is already installed, click **Reload** on its card after updating these files.
4. Pin **TranscriptGrab for YouTube** if you want its icon on the toolbar.

## Use

Open a YouTube video watch page and click the extension icon. Keep the popup open until the action finishes.

**Include timestamps** applies to all four buttons. Clear it for plain dialogue. Each popup starts with timestamps enabled.

- **Copy transcript** puts the transcript on your clipboard.
- **Open in editor** opens a temporary tab. Edit the text and copy or download the revised version before closing or reloading. Opening the editor leaves your clipboard unchanged. Remove timestamps strips the time at the start of each line. You can undo removal until you type again.
- **Markdown (.md)** downloads the title, source URL, description and transcript.
- **Plain text (.txt)** downloads just the transcript.

## Privacy and permissions

The popup uses activeTab and scripting to read the current YouTube watch page when you choose an action. It may expand the description and open YouTube's transcript panel, then tries to restore both. YouTube may load captions from its servers. TranscriptGrab has no analytics or external API calls.

clipboardWrite lets the popup copy the transcript. The editor receives the transcript in memory through a one-use extension channel. The extension stores no preferences or transcript history.

## Limitations and tests

Videos need a transcript. If timestamps are missing, clear Include timestamps. Automatic opening looks for English controls. If it fails, try opening the transcript manually. YouTube can change its layout.

Run Node.js 24's test suite with `node --test` from this directory. Tests use simulated pages.

## License

[MIT](LICENSE)
