'use strict';

(() => {
  const PANEL_SELECTOR =
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]';
  const MODERN_TEXT_SELECTOR = 'ytd-transcript-segment-renderer .segment-text';
  const LEGACY_TEXT_SELECTOR = 'ytd-transcript-body-renderer .cue';
  const VIEW_MODEL_SELECTOR = 'transcript-segment-view-model';
  const BUSY_SELECTOR =
    'yt-spinner, tp-yt-paper-spinner, ytd-continuation-item-renderer, yt-next-continuation, .loading, [aria-busy="true"]';

  function failure(code) {
    return { ok: false, code };
  }

  function videoIdFromUrl(href) {
    try {
      const url = new URL(href);
      if (url.protocol !== 'https:' || !['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
      if (url.pathname !== '/watch') return null;
      return url.searchParams.get('v') || null;
    } catch {
      return null;
    }
  }

  function renderedVideoId(document) {
    const flexy = document.querySelector('ytd-watch-flexy');
    if (flexy) return flexy.getAttribute('video-id') || null;
    const player = document.querySelector('ytd-player[video-id]');
    if (player) return player.getAttribute('video-id') || null;
    const meta = document.querySelector('meta[itemprop="videoId"]');
    return meta?.getAttribute('content') || null;
  }

  function isVisible(element, visibleAncestors) {
    for (let node = element; node; node = node.parentElement) {
      if (visibleAncestors?.has(node)) break;
      if (node.hidden || node.hasAttribute?.('hidden')) return false;
      if (node.getAttribute?.('aria-hidden') === 'true') return false;
      const state = node.getAttribute?.('visibility');
      if (state && /HIDDEN|COLLAPSED/i.test(state)) return false;
      if (node.style?.display === 'none' || node.style?.visibility === 'hidden') return false;
      if (typeof getComputedStyle === 'function') {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
      }
    }
    if (visibleAncestors) {
      for (let node = element; node && !visibleAncestors.has(node); node = node.parentElement) {
        visibleAncestors.add(node);
      }
    }
    if (typeof element.getClientRects === 'function' && element.getClientRects().length === 0) {
      return false;
    }
    return true;
  }

  function openPanel(document) {
    for (const panel of document.querySelectorAll('ytd-engagement-panel-section-list-renderer')) {
      const transcriptContent = panel.matches(PANEL_SELECTOR) ||
        panel.querySelector('transcript-segment-view-model, ytd-transcript-renderer, ytd-transcript-body-renderer') ||
        [...panel.querySelectorAll('ytd-engagement-panel-title-header-renderer')]
          .some(header => /transcript/i.test(header.textContent));
      if (!transcriptContent) continue;
      if (isVisible(panel)) return panel;
    }
    for (const renderer of document.querySelectorAll('ytd-transcript-renderer, ytd-transcript-body-renderer')) {
      if (isVisible(renderer)) return renderer;
    }
    return null;
  }

  function label(element) {
    return [element.getAttribute?.('aria-label'), element.getAttribute?.('title'), element.textContent]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function showTranscriptButton(document) {
    const root = document.querySelector('ytd-watch-flexy') || document;
    for (const button of root.querySelectorAll('button, tp-yt-paper-button')) {
      if (/show transcript/i.test(label(button)) && isVisible(button)) return button;
    }
    return null;
  }

  function expandDescription(document) {
    const root = document.querySelector('ytd-watch-metadata') ||
      document.querySelector('ytd-video-primary-info-renderer');
    if (!root) return null;
    for (const button of root.querySelectorAll('button, tp-yt-paper-button')) {
      if (!isVisible(button)) continue;
      if (button.getAttribute('id') === 'expand' || /^(?:\.\.\.more|show more|more)$/i.test(label(button))) {
        button.click();
        return root;
      }
    }
    return null;
  }

  function collapseDescription(root) {
    for (const button of root.querySelectorAll('button, tp-yt-paper-button')) {
      if (!isVisible(button)) continue;
      if (button.getAttribute('id') === 'collapse' || /^(?:show less|less)$/i.test(label(button))) {
        button.click();
        return;
      }
    }
  }

  function segmentEntries(panel) {
    // Recheck on every poll, but only inspect shared parents once per scan.
    const visibleAncestors = new Set();
    const visible = node => isVisible(node, visibleAncestors);
    const clean = value => value?.replace(/\s+/g, ' ').trim() || '';
    const timestamp = node => {
      const value = clean(node?.textContent);
      return /^\d+(?::\d{2}){1,2}$/.test(value) ? value : null;
    };
    const viewModels = [...panel.querySelectorAll(VIEW_MODEL_SELECTOR)];
    if (viewModels.length) {
      return viewModels
        .filter(visible)
        .map(segment => ({
          text: clean(segment.querySelector('.ytAttributedStringHost[role="text"]')?.textContent),
          time: timestamp(segment.querySelector('.ytwTranscriptSegmentViewModelTimestamp')),
        }))
        .filter(entry => entry.text);
    }
    const modern = [...panel.querySelectorAll(MODERN_TEXT_SELECTOR)];
    const nodes = modern.length ? modern : [...panel.querySelectorAll(LEGACY_TEXT_SELECTOR)];
    return nodes
      .filter(visible)
      .map(node => {
        const container = node.closest(modern.length ? 'ytd-transcript-segment-renderer' : '.cue-group') || node.parentElement;
        return {
          text: clean(node.textContent),
          time: timestamp(container?.querySelector(modern.length ? '.segment-timestamp' : '.timestamp')),
        };
      })
      .filter(entry => entry.text);
  }

  function isBusy(panel) {
    for (const node of panel.querySelectorAll(BUSY_SELECTOR)) {
      if (!isVisible(node)) continue;
      const tag = node.tagName?.toLowerCase();
      if ((tag === 'yt-spinner' || tag === 'tp-yt-paper-spinner') && !node.hasAttribute('active')) {
        continue;
      }
      return true;
    }
    return false;
  }

  function closeOpenedPanel(panel) {
    if (!panel || !isVisible(panel)) return;
    for (const button of panel.querySelectorAll('button, tp-yt-paper-button')) {
      if (isVisible(button) && /\bclose\b/i.test(label(button))) {
        button.click();
        return;
      }
    }
  }

  async function capture(options = {}) {
    const document = options.document || globalThis.document;
    const location = options.location || globalThis.location;
    const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
    const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 10000;
    const pollMs = Number.isFinite(options.pollMs) && options.pollMs > 0 ? options.pollMs : 100;
    const currentId = videoIdFromUrl(location?.href);
    if (!currentId || !document) return failure('NOT_VIDEO');
    const expectedId = options.expectedVideoId || currentId;
    const sameVideo = () =>
      videoIdFromUrl(location.href) === expectedId && renderedVideoId(document) === expectedId;
    if (!sameVideo()) return failure('NAVIGATED');

    let opened = false;
    let panel = null;
    let expandedDescription = null;
    let elapsed = 0;
    const wait = async () => {
      const ms = Math.min(pollMs, timeoutMs - elapsed);
      if (ms > 0) {
        await sleep(ms);
        elapsed += ms;
      }
    };

    try {
      panel = openPanel(document);
      if (!panel) {
        let show = showTranscriptButton(document);
        if (!show) {
          expandedDescription = expandDescription(document);
          if (!sameVideo()) return failure('NAVIGATED');
          show = showTranscriptButton(document);
          while (!show && elapsed < timeoutMs) {
            await wait();
            if (!sameVideo()) return failure('NAVIGATED');
            show = showTranscriptButton(document);
          }
        }
        if (!show) return failure('UNAVAILABLE');
        show.click();
        opened = true;
        if (!sameVideo()) return failure('NAVIGATED');
      }

      let previous = null;
      let quietMs = 0;
      let quietPolls = 0;
      let sawSegments = false;
      let sawBusy = false;
      while (true) {
        if (!sameVideo()) return failure('NAVIGATED');
        panel = openPanel(document);
        if (panel) {
          const busy = isBusy(panel);
          const entries = busy ? [] : segmentEntries(panel);
          sawSegments ||= entries.length > 0;
          sawBusy ||= busy;
          if (entries.length > 0 && !busy) {
            if (previous?.length === entries.length && entries.every((entry, i) =>
              entry.time === previous[i].time && entry.text === previous[i].text)) {
              quietMs += pollMs;
              quietPolls++;
            } else {
              previous = entries;
              quietMs = 0;
              quietPolls = 1;
            }
            if (quietPolls >= 3 && quietMs >= 400) {
              if (!sameVideo()) return failure('NAVIGATED');
              const result = {
                ok: true,
                timestampedText: !options.plainOnly && entries.every(entry => entry.time)
                  ? entries.map(entry => `[${entry.time}] ${entry.text}`).join('\n')
                  : null,
                count: entries.length,
              };
              if (!options.timestampedOnly) result.text = entries.map(entry => entry.text).join('\n');
              if (!options.includeMetadata) return result;
              const watch = document.querySelector('ytd-watch-flexy') || document;
              const title = watch.querySelector('ytd-watch-metadata h1, #info-contents h1')?.textContent.trim();
              if (title) result.title = title;
              for (const selector of [
                '#description-inline-expander #attributed-description-text',
                '#description-inline-expander #description-text',
                '#description #expanded yt-attributed-string',
                'ytd-video-secondary-info-renderer #description yt-formatted-string',
              ]) {
                const description = watch.querySelector(selector)?.textContent.trim();
                if (description) {
                  result.description = description;
                  break;
                }
              }
              return result;
            }
          } else {
            previous = null;
            quietMs = 0;
            quietPolls = 0;
          }
        } else {
          previous = null;
        }
        if (elapsed >= timeoutMs) break;
        await wait();
      }
      if (!sameVideo()) return failure('NAVIGATED');
      if (!panel) return failure('LOAD_FAILED');
      return failure(sawSegments || sawBusy ? 'INCOMPLETE' : 'UNAVAILABLE');
    } catch {
      return failure(sameVideo() ? 'LOAD_FAILED' : 'NAVIGATED');
    } finally {
      if (opened) {
        try { closeOpenedPanel(panel || (sameVideo() ? openPanel(document) : null)); }
        catch { /* Closing is best effort. */ }
      }
      if (expandedDescription) {
        try { if (sameVideo()) collapseDescription(expandedDescription); }
        catch { /* Description restoration is best effort. */ }
      }
    }
  }

  const TranscriptCopier = { capture };
  globalThis.TranscriptCopier = TranscriptCopier;
  if (typeof module !== 'undefined' && module.exports) module.exports = { TranscriptCopier };
})();
