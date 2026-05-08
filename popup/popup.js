/* Copy — popup controller (v1.1)
 * Forwards user actions to the background service worker, which routes
 * them to the active tab's content script. Adds output / color format
 * selectors and a clipboard history viewer.
 */
(function () {
  'use strict';

  const HISTORY_KEY = 'copy-ext:history';
  const OUTPUT_KEY = 'copy-ext:output-format';
  const COLOR_KEY = 'copy-ext:color-format';
  const HISTORY_HIDDEN_KEY = 'copy-ext:history-hidden';

  const VALID_OUTPUTS = ['css', 'scss', 'styled', 'js', 'tailwind'];
  const VALID_COLORS = ['rgb', 'hex', 'hsl', 'oklch'];

  const els = {
    status: document.getElementById('status'),
    statusDot: document.querySelector('#status .dot'),
    statusText: document.querySelector('#status .status-text'),
    restricted: document.getElementById('restricted'),
    optDropInherited: document.getElementById('opt-drop-inherited'),
    optCustomProps: document.getElementById('opt-custom-props'),
    outputSeg: document.querySelector('[data-role="output-format"]'),
    colorSeg: document.querySelector('[data-role="color-format"]'),
    historySection: document.getElementById('history-section'),
    historyBody: document.getElementById('history-body'),
    historyClear: document.getElementById('history-clear'),
    historyToggle: document.getElementById('history-toggle')
  };

  const STATE_LABELS = {
    off: 'Idle',
    inspect: 'Inspecting',
    pinned: 'Pinned',
    area: 'Area select'
  };

  function setStatus(mode) {
    els.statusDot.dataset.state = mode;
    els.statusText.textContent = STATE_LABELS[mode] || 'Idle';
    document.querySelectorAll('.mode-btn').forEach(btn => {
      const action = btn.dataset.action;
      const active = (action === 'inspect' && (mode === 'inspect' || mode === 'pinned')) ||
                     (action === 'area' && mode === 'area');
      btn.classList.toggle('is-active', active);
    });
  }

  async function refreshState() {
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'copy-ext:popup-action',
        action: 'get-state'
      });
      if (res && res.error === 'restricted-url') {
        els.restricted.hidden = false;
        document.querySelectorAll('.mode-btn, .stop-btn').forEach(b => b.disabled = true);
        return;
      }
      els.restricted.hidden = true;
      document.querySelectorAll('.mode-btn, .stop-btn').forEach(b => b.disabled = false);
      setStatus((res && res.mode) || 'off');
    } catch (_) {
      setStatus('off');
    }
  }

  async function send(action, payload) {
    try {
      return await chrome.runtime.sendMessage({
        type: 'copy-ext:popup-action',
        action,
        payload
      });
    } catch (_) {
      return null;
    }
  }

  // ───────────────────────────────────────────────────────────────────
  // Format pickers
  // ───────────────────────────────────────────────────────────────────
  function highlightSeg(segEl, key, value) {
    segEl.querySelectorAll('button').forEach(btn => {
      const matches = btn.dataset[key] === value;
      if (matches) btn.setAttribute('data-active', '');
      else btn.removeAttribute('data-active');
    });
  }

  function loadFormats() {
    chrome.storage.local.get({ [OUTPUT_KEY]: 'css', [COLOR_KEY]: 'rgb' }, (data) => {
      const out = VALID_OUTPUTS.includes(data[OUTPUT_KEY]) ? data[OUTPUT_KEY] : 'css';
      const col = VALID_COLORS.includes(data[COLOR_KEY]) ? data[COLOR_KEY] : 'rgb';
      highlightSeg(els.outputSeg, 'out', out);
      highlightSeg(els.colorSeg, 'fmt', col);
    });
  }

  els.outputSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-out]');
    if (!btn) return;
    const out = btn.dataset.out;
    if (!VALID_OUTPUTS.includes(out)) return;
    highlightSeg(els.outputSeg, 'out', out);
    chrome.storage.local.set({ [OUTPUT_KEY]: out });
    send('set-format', { outputFormat: out });
  });

  els.colorSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-fmt]');
    if (!btn) return;
    const fmt = btn.dataset.fmt;
    if (!VALID_COLORS.includes(fmt)) return;
    highlightSeg(els.colorSeg, 'fmt', fmt);
    chrome.storage.local.set({ [COLOR_KEY]: fmt });
    send('set-format', { colorFormat: fmt });
  });

  // ───────────────────────────────────────────────────────────────────
  // History
  // ───────────────────────────────────────────────────────────────────
  function timeAgo(ts) {
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 5) return 'just now';
    if (s < 60) return `${s}s ago`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    return `${d}d ago`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderHistory(list) {
    if (!list || !list.length) {
      els.historyBody.innerHTML =
        '<div class="history-empty">Nothing copied yet — start with Inspect.</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach((entry, i) => {
      const e = document.createElement('div');
      e.className = 'history-entry';
      e.dataset.index = String(i);
      const kind = (entry.kind || 'css').toUpperCase();
      const label = entry.label || entry.url || '—';
      const ago = entry.ts ? timeAgo(entry.ts) : '';
      const preview = (entry.text || '').slice(0, 240);
      e.innerHTML =
        `<div class="meta">` +
          `<span class="kind">${escapeHtml(kind)}</span>` +
          `<span class="lbl" title="${escapeHtml(label)}">${escapeHtml(label)}</span>` +
          `<span class="ago">${escapeHtml(ago)}</span>` +
        `</div>` +
        `<div class="preview">${escapeHtml(preview)}<span class="copy-hint"> ↵ click to re-copy</span></div>`;
      frag.appendChild(e);
    });
    els.historyBody.replaceChildren(frag);
  }

  function loadHistory() {
    chrome.storage.local.get({ [HISTORY_KEY]: [], [HISTORY_HIDDEN_KEY]: false }, (data) => {
      renderHistory(data[HISTORY_KEY] || []);
      const hidden = !!data[HISTORY_HIDDEN_KEY];
      els.historyBody.style.display = hidden ? 'none' : '';
      els.historyToggle.textContent = hidden ? 'Show' : 'Hide';
    });
  }

  els.historyClear.addEventListener('click', () => {
    chrome.storage.local.set({ [HISTORY_KEY]: [] }, () => loadHistory());
  });

  els.historyToggle.addEventListener('click', () => {
    chrome.storage.local.get({ [HISTORY_HIDDEN_KEY]: false }, (data) => {
      const next = !data[HISTORY_HIDDEN_KEY];
      chrome.storage.local.set({ [HISTORY_HIDDEN_KEY]: next }, () => loadHistory());
    });
  });

  els.historyBody.addEventListener('click', async (e) => {
    const entry = e.target.closest('.history-entry');
    if (!entry) return;
    const idx = parseInt(entry.dataset.index, 10);
    chrome.storage.local.get({ [HISTORY_KEY]: [] }, async (data) => {
      const list = data[HISTORY_KEY] || [];
      const item = list[idx];
      if (!item || !item.text) return;
      try {
        await navigator.clipboard.writeText(item.text);
      } catch (_) {
        // fallback via background
        await send('clipboard-write', { text: item.text });
      }
      const orig = entry.querySelector('.copy-hint');
      if (orig) {
        orig.textContent = ' ✓ copied!';
        setTimeout(() => { orig.textContent = ' ↵ click to re-copy'; }, 1100);
      }
    });
  });

  // Listen for live history updates while popup is open
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[HISTORY_KEY]) loadHistory();
  });

  // ───────────────────────────────────────────────────────────────────
  // Mode buttons + options
  // ───────────────────────────────────────────────────────────────────
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'history-clear' || action === 'history-toggle') return;
    if (action === 'inspect' || action === 'area' || action === 'stop') {
      await send(action);
      if (action !== 'stop') window.close();
      else refreshState();
      return;
    }
    if (action === 'copy-page' || action === 'copy-page-html') {
      await send(action);
      window.close();
      return;
    }
  });

  function loadOptions() {
    chrome.storage.local.get({ dropInherited: false, includeCustomProperties: false }, (opts) => {
      els.optDropInherited.checked = !!opts.dropInherited;
      els.optCustomProps.checked = !!opts.includeCustomProperties;
    });
  }

  function commitOptions() {
    const opts = {
      dropInherited: els.optDropInherited.checked,
      includeCustomProperties: els.optCustomProps.checked
    };
    chrome.storage.local.set(opts);
    send('set-options', opts);
  }

  els.optDropInherited.addEventListener('change', commitOptions);
  els.optCustomProps.addEventListener('change', commitOptions);

  loadOptions();
  loadFormats();
  loadHistory();
  refreshState();
})();
