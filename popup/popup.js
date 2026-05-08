/* Copy — popup controller
 * Forwards user actions to the background service worker, which routes
 * them to the active tab's content script.
 */
(function () {
  'use strict';

  const els = {
    status: document.getElementById('status'),
    statusDot: document.querySelector('#status .dot'),
    statusText: document.querySelector('#status .status-text'),
    restricted: document.getElementById('restricted'),
    optDropInherited: document.getElementById('opt-drop-inherited'),
    optCustomProps: document.getElementById('opt-custom-props')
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

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'inspect' || action === 'area' || action === 'stop') {
      await send(action);
      // Close popup so the user can interact with the page.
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

  // Persist + apply options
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
  refreshState();
})();
