/* Copy — Inspector
 * Hover an element → highlight it + show a CSS tooltip à la CSS Scan 4.0.
 * Click  → copy the element's CSS to clipboard.
 * Shift+Click → copy CSS + HTML.
 * Space  → pin the current element so the tooltip stays put while you read.
 * ↑ / ↓  → walk parent / first-child while pinned.
 * Esc    → exit inspector.
 */
(function () {
  'use strict';

  // Guard against repeated content-script injections (e.g. SPA navigation,
  // re-running scripting.executeScript). We only ever want one instance.
  if (window.__CopyExtInspectorLoaded) return;
  window.__CopyExtInspectorLoaded = true;

  const css = window.__CopyExtCss;
  const cleaner = window.__CopyExtStyleCleaner;
  const exporter = window.__CopyExtExporter;
  const areaSelect = window.__CopyExtAreaSelect;

  const STATE = {
    mode: 'off',          // 'off' | 'inspect' | 'area' | 'pinned'
    target: null,
    pinned: null,
    overlay: null,
    dimLabel: null,
    tooltip: null,
    tooltipBody: null,
    tooltipHead: null,
    tooltipMeta: null,
    tooltipFoot: null,
    rafId: 0,
    lastMouseEvent: null,
    options: {
      includeCustomProperties: false,
      dropInherited: false
    }
  };

  // ────────────────────────────────────────────────────────────────────
  // Lifecycle
  // ────────────────────────────────────────────────────────────────────

  function activate(mode) {
    if (mode === 'inspect') startInspect();
    else if (mode === 'area') startArea();
  }

  function deactivate() {
    if (STATE.mode === 'inspect' || STATE.mode === 'pinned') stopInspect();
    if (STATE.mode === 'area' && areaSelect) areaSelect.stop();
    STATE.mode = 'off';
    notifyState();
  }

  function startInspect() {
    if (STATE.mode === 'inspect' || STATE.mode === 'pinned') return;
    if (STATE.mode === 'area' && areaSelect) areaSelect.stop();
    STATE.mode = 'inspect';
    ensureUI();
    document.documentElement.classList.add('__copy_ext_inspecting__');
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll, true);
    notifyState();
  }

  function stopInspect() {
    document.documentElement.classList.remove('__copy_ext_inspecting__');
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mouseover', onMouseOver, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onScroll, true);
    hideOverlay();
    hideTooltip();
    STATE.target = null;
    STATE.pinned = null;
    STATE.mode = 'off';
  }

  function startArea() {
    if (!areaSelect) return;
    if (STATE.mode === 'inspect' || STATE.mode === 'pinned') stopInspect();
    STATE.mode = 'area';
    notifyState();
    areaSelect.start(result => {
      STATE.mode = 'off';
      notifyState();
      if (!result.ok) {
        if (result.reason === 'no-elements') {
          showToast('Nothing inside the selection — try again', 'error');
        }
        return;
      }
      const data = exporter.exportElementsAsHtmlCss(result.elements, result.root);
      copyHtmlAndCss(data, `${result.elements.length} element(s)`);
    });
  }

  // ────────────────────────────────────────────────────────────────────
  // UI scaffolding
  // ────────────────────────────────────────────────────────────────────

  function ensureUI() {
    if (!STATE.overlay) {
      STATE.overlay = document.createElement('div');
      STATE.overlay.id = '__copy_ext_overlay__';
      STATE.overlay.style.display = 'none';
    }
    if (!STATE.dimLabel) {
      STATE.dimLabel = document.createElement('div');
      STATE.dimLabel.id = '__copy_ext_dim_label__';
      STATE.dimLabel.style.display = 'none';
    }
    if (!STATE.tooltip) {
      STATE.tooltip = document.createElement('div');
      STATE.tooltip.id = '__copy_ext_tooltip__';
      STATE.tooltip.style.display = 'none';
      STATE.tooltip.innerHTML = `
        <div class="copy-ext-tt-head">
          <div class="copy-ext-tt-nav">
            <button data-act="up" title="Parent (↑)">▲</button>
            <button data-act="down" title="First child (↓)">▼</button>
          </div>
          <div class="copy-ext-tt-crumb" data-role="crumb-parent"></div>
          <div class="copy-ext-tt-crumb is-current" data-role="crumb-current"></div>
          <div class="copy-ext-tt-crumb" data-role="crumb-child"></div>
        </div>
        <div class="copy-ext-tt-meta">
          <div class="copy-ext-tt-title" data-role="title"></div>
          <div class="copy-ext-tt-info" data-role="dim"><span class="icon dim"></span><span data-role="dim-text"></span></div>
          <div class="copy-ext-tt-info" data-role="font"><span class="icon font"></span><span data-role="font-text"></span></div>
        </div>
        <div class="copy-ext-tt-body" data-role="body"></div>
        <div class="copy-ext-tt-foot">
          <div class="hint" data-role="hint">Click to copy · <kbd>Space</kbd> pin · <kbd>Esc</kbd> exit</div>
          <div class="copy-ext-tt-actions">
            <button data-act="copy-css">Copy CSS</button>
            <button data-act="copy-html">Copy HTML</button>
            <button data-act="copy-both">Copy HTML+CSS</button>
          </div>
        </div>
      `;
      STATE.tooltip.addEventListener('click', onTooltipClick, true);
      STATE.tooltip.addEventListener('mousedown', e => e.stopPropagation(), true);
      STATE.tooltip.addEventListener('mouseup', e => e.stopPropagation(), true);
      STATE.tooltipBody = STATE.tooltip.querySelector('[data-role="body"]');
    }
    if (!STATE.overlay.parentNode) document.documentElement.appendChild(STATE.overlay);
    if (!STATE.dimLabel.parentNode) document.documentElement.appendChild(STATE.dimLabel);
    if (!STATE.tooltip.parentNode) document.documentElement.appendChild(STATE.tooltip);
  }

  function hideOverlay() {
    if (STATE.overlay) STATE.overlay.style.display = 'none';
    if (STATE.dimLabel) STATE.dimLabel.style.display = 'none';
  }

  function hideTooltip() {
    if (STATE.tooltip) STATE.tooltip.style.display = 'none';
  }

  // ────────────────────────────────────────────────────────────────────
  // Pointer + key handling
  // ────────────────────────────────────────────────────────────────────

  function onMouseMove(e) {
    STATE.lastMouseEvent = e;
    if (STATE.mode === 'pinned') return;
    if (isOurNode(e.target)) return;
    setTarget(e.target);
    positionTooltipNear(e.clientX, e.clientY);
  }

  function onMouseOver(e) {
    if (STATE.mode === 'pinned') return;
    if (isOurNode(e.target)) return;
    setTarget(e.target);
  }

  function onClick(e) {
    if (isOurNode(e.target)) return;
    if (STATE.mode !== 'inspect' && STATE.mode !== 'pinned') return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    const target = STATE.pinned || STATE.target || e.target;
    if (!target) return;
    if (e.shiftKey) {
      copyHtmlAndCssFor(target);
    } else if (e.altKey) {
      copyHtmlOnlyFor(target);
    } else {
      copyCssFor(target);
    }
  }

  function onContextMenu(e) {
    if (STATE.mode !== 'inspect' && STATE.mode !== 'pinned') return;
    if (isOurNode(e.target)) return;
    // Allow normal context menu — extension's contextMenus.onClicked
    // handler will pick it up. We just suppress it inside our tooltip.
  }

  function onKeyDown(e) {
    if (STATE.mode !== 'inspect' && STATE.mode !== 'pinned') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (STATE.mode === 'pinned') {
        STATE.pinned = null;
        STATE.mode = 'inspect';
        STATE.overlay.classList.remove('copy-ext-pinned');
        notifyState();
      } else {
        deactivate();
      }
      return;
    }
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      togglePin();
      return;
    }
    if (STATE.mode === 'pinned' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'ArrowUp') walkUp();
      else walkDown();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      e.stopPropagation();
      const target = STATE.pinned || STATE.target;
      if (target) copyCssFor(target);
    }
  }

  function onScroll() {
    if (!STATE.target && !STATE.pinned) return;
    if (STATE.rafId) cancelAnimationFrame(STATE.rafId);
    STATE.rafId = requestAnimationFrame(() => {
      const t = STATE.pinned || STATE.target;
      if (t) {
        positionOverlayFor(t);
        if (STATE.lastMouseEvent && STATE.mode === 'inspect') {
          positionTooltipNear(STATE.lastMouseEvent.clientX, STATE.lastMouseEvent.clientY);
        } else if (STATE.mode === 'pinned') {
          positionTooltipForPinned();
        }
      }
    });
  }

  function onTooltipClick(e) {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const act = btn.getAttribute('data-act');
    const target = STATE.pinned || STATE.target;
    if (!target) return;
    switch (act) {
      case 'copy-css': copyCssFor(target); break;
      case 'copy-html': copyHtmlOnlyFor(target); break;
      case 'copy-both': copyHtmlAndCssFor(target); break;
      case 'up': walkUp(); break;
      case 'down': walkDown(); break;
    }
  }

  // ────────────────────────────────────────────────────────────────────
  // Target / overlay positioning
  // ────────────────────────────────────────────────────────────────────

  function setTarget(el) {
    if (!el || el === STATE.target) return;
    if (isOurNode(el)) return;
    STATE.target = el;
    positionOverlayFor(el);
    renderTooltipFor(el);
    STATE.overlay.style.display = 'block';
    STATE.dimLabel.style.display = 'block';
    STATE.tooltip.style.display = 'flex';
  }

  function positionOverlayFor(el) {
    if (!el || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    STATE.overlay.style.left = r.left + 'px';
    STATE.overlay.style.top = r.top + 'px';
    STATE.overlay.style.width = r.width + 'px';
    STATE.overlay.style.height = r.height + 'px';

    const labelText = `${Math.round(r.width)} × ${Math.round(r.height)}`;
    STATE.dimLabel.textContent = labelText;
    let lx = r.left;
    let ly = r.bottom + 4;
    if (ly + 22 > window.innerHeight) ly = r.top - 22;
    if (ly < 0) ly = 4;
    if (lx + 80 > window.innerWidth) lx = window.innerWidth - 80;
    STATE.dimLabel.style.left = Math.max(0, lx) + 'px';
    STATE.dimLabel.style.top = Math.max(0, ly) + 'px';
  }

  function positionTooltipNear(x, y) {
    const tt = STATE.tooltip;
    const margin = 16;
    // Defer measuring until after paint to get the correct rect.
    const rect = tt.getBoundingClientRect();
    let tx = x + 18;
    let ty = y + 18;
    if (tx + rect.width + margin > window.innerWidth) tx = x - rect.width - 18;
    if (ty + rect.height + margin > window.innerHeight) ty = window.innerHeight - rect.height - margin;
    if (tx < margin) tx = margin;
    if (ty < margin) ty = margin;
    tt.style.left = tx + 'px';
    tt.style.top = ty + 'px';
  }

  function positionTooltipForPinned() {
    if (!STATE.pinned) return;
    const r = STATE.pinned.getBoundingClientRect();
    positionTooltipNear(r.right, r.top);
  }

  // ────────────────────────────────────────────────────────────────────
  // Tooltip rendering
  // ────────────────────────────────────────────────────────────────────

  function renderTooltipFor(el) {
    if (!STATE.tooltip) return;
    const root = STATE.tooltip;
    const computed = window.getComputedStyle(el);
    const styles = cleaner.getAppliedStyles(el, STATE.options);

    // Breadcrumb
    const parent = el.parentElement;
    const child = el.firstElementChild;
    const parentRole = root.querySelector('[data-role="crumb-parent"]');
    const currentRole = root.querySelector('[data-role="crumb-current"]');
    const childRole = root.querySelector('[data-role="crumb-child"]');
    parentRole.textContent = parent ? css.labelFor(parent) : '';
    parentRole.style.display = parent ? '' : 'none';
    currentRole.innerHTML = '↳ ' + escapeHtml(css.labelFor(el));
    childRole.textContent = child ? '↳ ' + css.labelFor(child) : '';
    childRole.style.display = child ? '' : 'none';

    // Title
    const titleRole = root.querySelector('[data-role="title"]');
    titleRole.innerHTML = labelHtml(el);

    // Dimensions
    const r = el.getBoundingClientRect();
    root.querySelector('[data-role="dim-text"]').textContent =
      `${Math.round(r.width * 100) / 100} × ${Math.round(r.height * 100) / 100}`;

    // Font
    const fontFamily = (computed.fontFamily || '').split(',')[0].replace(/['"]/g, '').trim();
    const fontSize = computed.fontSize;
    const fontWeight = computed.fontWeight;
    const fontText = `${fontFamily || 'sans-serif'} ${fontWeight || '400'} ${fontSize}`;
    root.querySelector('[data-role="font-text"]').textContent = fontText;

    // Body — props
    STATE.tooltipBody.innerHTML = '';
    const frag = document.createDocumentFragment();
    styles.forEach(([prop, value]) => {
      frag.appendChild(buildPropLine(prop, value));
    });
    if (styles.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:#94a3b8;font-style:italic;padding:8px 0;';
      empty.textContent = 'No distinctive styles — element uses browser defaults.';
      frag.appendChild(empty);
    }
    STATE.tooltipBody.appendChild(frag);

    // Pinned hint
    const hintRole = root.querySelector('[data-role="hint"]');
    if (STATE.mode === 'pinned') {
      hintRole.innerHTML =
        'Pinned · <kbd>↑</kbd>/<kbd>↓</kbd> walk DOM · <kbd>Space</kbd> unpin · <kbd>Esc</kbd> exit';
    } else {
      hintRole.innerHTML =
        'Click to copy · <kbd>Space</kbd> pin · <kbd>Esc</kbd> exit';
    }
  }

  function buildPropLine(prop, value) {
    const line = document.createElement('div');
    line.className = 'copy-ext-tt-prop';
    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = prop;
    const colon = document.createTextNode(': ');
    const valWrap = document.createElement('span');
    valWrap.className = 'val';
    valWrap.appendChild(formatValue(prop, value));
    const semi = document.createTextNode(';');
    line.appendChild(key);
    line.appendChild(colon);
    line.appendChild(valWrap);
    line.appendChild(semi);
    return line;
  }

  function formatValue(prop, value) {
    const wrap = document.createElement('span');
    if (!value) {
      wrap.textContent = '';
      return wrap;
    }
    // Tokenise color tokens for swatches; keep the rest literal.
    const tokens = css.extractColorTokens(value);
    if (tokens.length === 0) {
      wrap.textContent = value;
      return wrap;
    }
    let cursor = 0;
    tokens.forEach(({ token, index, hex }) => {
      if (index > cursor) {
        wrap.appendChild(document.createTextNode(value.slice(cursor, index)));
      }
      if (hex) {
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.setProperty('--copy-ext-swatch', hex);
        wrap.appendChild(sw);
      }
      const tok = document.createElement('span');
      tok.className = 'color-token';
      tok.textContent = token;
      wrap.appendChild(tok);
      cursor = index + token.length;
    });
    if (cursor < value.length) {
      wrap.appendChild(document.createTextNode(value.slice(cursor)));
    }
    return wrap;
  }

  function labelHtml(el) {
    const tag = `<span class="tag">${escapeHtml(el.tagName.toLowerCase())}</span>`;
    const id = el.id ? `<span class="id">#${escapeHtml(el.id)}</span>` : '';
    const classes = (el.getAttribute('class') || '')
      .split(/\s+/)
      .filter(Boolean)
      .filter(c => !c.startsWith('__copy_ext_'))
      .map(c => `<span class="cls">.${escapeHtml(c)}</span>`)
      .join('');
    return tag + id + classes;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ────────────────────────────────────────────────────────────────────
  // Pin / DOM walk
  // ────────────────────────────────────────────────────────────────────

  function togglePin() {
    if (STATE.mode === 'pinned') {
      STATE.pinned = null;
      STATE.mode = 'inspect';
      STATE.overlay.classList.remove('copy-ext-pinned');
    } else if (STATE.target) {
      STATE.pinned = STATE.target;
      STATE.mode = 'pinned';
      STATE.overlay.classList.add('copy-ext-pinned');
      positionTooltipForPinned();
      renderTooltipFor(STATE.pinned);
    }
    notifyState();
  }

  function walkUp() {
    if (!STATE.pinned) return;
    const next = STATE.pinned.parentElement;
    if (!next || next === document.documentElement) return;
    if (isOurNode(next)) return;
    STATE.pinned = next;
    STATE.target = next;
    positionOverlayFor(next);
    renderTooltipFor(next);
    positionTooltipForPinned();
  }

  function walkDown() {
    if (!STATE.pinned) return;
    const next = STATE.pinned.firstElementChild;
    if (!next) return;
    if (isOurNode(next)) return;
    STATE.pinned = next;
    STATE.target = next;
    positionOverlayFor(next);
    renderTooltipFor(next);
    positionTooltipForPinned();
  }

  // ────────────────────────────────────────────────────────────────────
  // Copy actions
  // ────────────────────────────────────────────────────────────────────

  function copyCssFor(el) {
    const styles = cleaner.getAppliedStyles(el, STATE.options);
    const selector = css.labelFor(el) || el.tagName.toLowerCase();
    const text = css.renderCssBlock(selector, styles);
    css.copyToClipboard(text).then(ok => {
      showToast(ok ? `Copied CSS for ${selector}` : 'Copy failed', ok ? '' : 'error');
    });
  }

  function copyHtmlOnlyFor(el) {
    const html = css.getCleanHtml(el);
    css.copyToClipboard(html).then(ok => {
      showToast(ok ? 'Copied HTML' : 'Copy failed', ok ? '' : 'error');
    });
  }

  function copyHtmlAndCssFor(el) {
    const data = exporter.exportElementAsHtmlCss(el);
    copyHtmlAndCss(data, css.labelFor(el));
  }

  function copyHtmlAndCss(data, label) {
    css.copyToClipboard(data.combined).then(ok => {
      showToast(ok
        ? `Copied HTML+CSS${label ? ' for ' + label : ''}`
        : 'Copy failed', ok ? '' : 'error');
    });
  }

  function copyFullPage() {
    const data = exporter.exportFullPage();
    css.copyToClipboard(data.combined).then(ok => {
      showToast(ok ? 'Copied full page HTML+CSS' : 'Copy failed', ok ? '' : 'error');
    });
  }

  // ────────────────────────────────────────────────────────────────────
  // Toast
  // ────────────────────────────────────────────────────────────────────

  let toastTimer = 0;
  function showToast(message, level) {
    let toast = document.getElementById('__copy_ext_toast__');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = '__copy_ext_toast__';
      toast.innerHTML = '<span class="icon"></span><span class="msg"></span>';
      document.documentElement.appendChild(toast);
    }
    toast.querySelector('.msg').textContent = message;
    toast.classList.toggle('copy-ext-toast-error', level === 'error');
    requestAnimationFrame(() => toast.classList.add('copy-ext-toast-show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('copy-ext-toast-show');
    }, 1700);
  }

  // ────────────────────────────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────────────────────────────

  function isOurNode(el) {
    if (!el || !el.closest) return false;
    return !!(
      el.closest('#__copy_ext_overlay__') ||
      el.closest('#__copy_ext_tooltip__') ||
      el.closest('#__copy_ext_dim_label__') ||
      el.closest('#__copy_ext_area__') ||
      el.closest('#__copy_ext_area_label__') ||
      el.closest('#__copy_ext_area_hint__') ||
      el.closest('#__copy_ext_toast__') ||
      el.closest('#__copy_ext_baseline_iframe__')
    );
  }

  function notifyState() {
    try {
      chrome.runtime.sendMessage({ type: 'copy-ext:state', mode: STATE.mode });
    } catch (_) { /* extension context may be invalid */ }
  }

  // ────────────────────────────────────────────────────────────────────
  // Message bridge with popup / background
  // ────────────────────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'copy-ext:get-state':
        sendResponse({ mode: STATE.mode });
        return true;
      case 'copy-ext:activate':
        activate(msg.mode);
        sendResponse({ ok: true, mode: STATE.mode });
        return true;
      case 'copy-ext:deactivate':
        deactivate();
        sendResponse({ ok: true });
        return true;
      case 'copy-ext:copy-page':
        copyFullPage();
        sendResponse({ ok: true });
        return true;
      case 'copy-ext:copy-page-html':
        css.copyToClipboard(css.getCleanHtml(document.documentElement)).then(ok => {
          showToast(ok ? 'Copied page HTML' : 'Copy failed', ok ? '' : 'error');
          sendResponse({ ok });
        });
        return true;
      case 'copy-ext:set-options':
        Object.assign(STATE.options, msg.options || {});
        if (cleaner.clearCache) cleaner.clearCache();
        sendResponse({ ok: true });
        return true;
    }
    return false;
  });

  window.__CopyExtInspector = {
    activate,
    deactivate,
    copyFullPage
  };
})();
