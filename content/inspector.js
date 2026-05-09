/* Copy — Inspector
 * Hover an element → highlight it + show a CSS tooltip à la CSS Scan 4.0.
 * Click  → copy the element's CSS to clipboard.
 * Shift+Click → copy CSS + HTML.
 * Alt+Click → copy HTML only.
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

  const PSEUDO_LIST = ['hover', 'focus', 'active', 'visited'];

  const STATE = {
    mode: 'off',          // 'off' | 'inspect' | 'area' | 'pinned'
    target: null,
    pinned: null,
    overlay: null,
    dimLabel: null,
    tooltip: null,
    tooltipBody: null,
    pseudoBody: null,
    rafId: 0,
    lastMouseEvent: null,
    activePseudos: new Set(),       // currently expanded pseudo-class sections
    colorFormat: 'rgb',             // rgb | hex | hsl | oklch
    outputFormat: 'css',            // css | scss | styled | js | tailwind
    pseudoCache: null,              // last pseudo result for the current target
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
    STATE.activePseudos.clear();
    STATE.pseudoCache = null;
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
            <button class="is-close" data-act="close" title="Close inspector (Esc)" aria-label="Close inspector">×</button>
            <button data-act="up" title="Parent (↑)" aria-label="Walk to parent">▲</button>
            <button data-act="down" title="First child (↓)" aria-label="Walk to first child">▼</button>
          </div>
          <div class="copy-ext-tt-crumb" data-role="crumb-parent"></div>
          <div class="copy-ext-tt-crumb is-current" data-role="crumb-current"></div>
          <div class="copy-ext-tt-crumb" data-role="crumb-child"></div>
        </div>
        <div class="copy-ext-tt-formats">
          <div class="copy-ext-tt-fmt-group" data-role="color-format" title="Color format">
            <button data-fmt="rgb" data-active>RGB</button>
            <button data-fmt="hex">HEX</button>
            <button data-fmt="hsl">HSL</button>
            <button data-fmt="oklch">OKLCH</button>
          </div>
          <div class="copy-ext-tt-fmt-group" data-role="output-format" title="Output format on copy">
            <button data-out="css" data-active>CSS</button>
            <button data-out="scss">SCSS</button>
            <button data-out="styled">styled</button>
            <button data-out="js">JS</button>
            <button data-out="tailwind">TW</button>
          </div>
        </div>
        <div class="copy-ext-tt-pseudo-row" data-role="pseudo-row"></div>
        <div class="copy-ext-tt-meta">
          <div class="copy-ext-tt-title" data-role="title"></div>
          <div class="copy-ext-tt-info" data-role="dim"><span class="icon dim"></span><span data-role="dim-text"></span></div>
          <div class="copy-ext-tt-info" data-role="font"><span class="icon font"></span><span data-role="font-text"></span></div>
        </div>
        <div class="copy-ext-tt-body" data-role="body"></div>
        <div class="copy-ext-tt-pseudo-body" data-role="pseudo-body"></div>
        <div class="copy-ext-tt-foot">
          <div class="hint" data-role="hint">Click to copy · <kbd>Space</kbd> pin · <kbd>Esc</kbd> exit</div>
          <div class="copy-ext-tt-actions">
            <button data-act="history" title="Clipboard history">⎘</button>
            <button data-act="copy-css" title="Copy CSS for the selected element">Copy CSS</button>
            <button data-act="copy-html" title="Copy HTML for the selected subtree">Copy HTML</button>
            <button data-act="copy-both" title="Copy HTML + CSS for the selected subtree only">Copy HTML+CSS</button>
            <button data-act="copy-full" class="is-full" title="Copy FULL page HTML + CSS (whole site)">Copy FULL</button>
          </div>
        </div>
      `;
      buildPseudoRow();
      STATE.tooltip.addEventListener('click', onTooltipClick, true);
      STATE.tooltip.addEventListener('mousedown', e => e.stopPropagation(), true);
      STATE.tooltip.addEventListener('mouseup', e => e.stopPropagation(), true);
      STATE.tooltip.addEventListener('keydown', onTooltipKeyDown, true);
      STATE.tooltipBody = STATE.tooltip.querySelector('[data-role="body"]');
      STATE.pseudoBody = STATE.tooltip.querySelector('[data-role="pseudo-body"]');
    }
    if (!STATE.overlay.parentNode) document.documentElement.appendChild(STATE.overlay);
    if (!STATE.dimLabel.parentNode) document.documentElement.appendChild(STATE.dimLabel);
    if (!STATE.tooltip.parentNode) document.documentElement.appendChild(STATE.tooltip);
  }

  function buildPseudoRow() {
    const row = STATE.tooltip.querySelector('[data-role="pseudo-row"]');
    PSEUDO_LIST.forEach(p => {
      const btn = document.createElement('button');
      btn.className = 'copy-ext-pseudo-toggle';
      btn.dataset.pseudo = p;
      btn.innerHTML = `<span class="dot"></span>:${p}<span class="ct" data-role="ct"></span>`;
      row.appendChild(btn);
    });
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
    const deep = (css.deepElementFromPoint && css.deepElementFromPoint(e.clientX, e.clientY)) || e.target;
    if (isOurNode(deep)) return;
    setTarget(deep);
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
    // If the user is editing inside the tooltip, let the keys flow.
    if (STATE.tooltip && STATE.tooltip.contains(document.activeElement) &&
        document.activeElement.isContentEditable) {
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const panel = document.getElementById('__copy_ext_history__');
      if (panel && panel.style.display !== 'none') {
        closeHistoryPanel();
        return;
      }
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

  function onTooltipKeyDown(e) {
    // Stop the page from grabbing keys while the user types in editable
    // value spans.
    e.stopPropagation();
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
    const fmtBtn = e.target.closest('button[data-fmt]');
    const outBtn = e.target.closest('button[data-out]');
    const psBtn = e.target.closest('.copy-ext-pseudo-toggle');
    const actBtn = e.target.closest('button[data-act]');

    if (fmtBtn) {
      e.preventDefault(); e.stopPropagation();
      STATE.colorFormat = fmtBtn.dataset.fmt;
      Array.from(fmtBtn.parentElement.querySelectorAll('button'))
        .forEach(b => b.removeAttribute('data-active'));
      fmtBtn.setAttribute('data-active', '');
      const target = STATE.pinned || STATE.target;
      if (target) renderTooltipFor(target);
      return;
    }
    if (outBtn) {
      e.preventDefault(); e.stopPropagation();
      STATE.outputFormat = outBtn.dataset.out;
      Array.from(outBtn.parentElement.querySelectorAll('button'))
        .forEach(b => b.removeAttribute('data-active'));
      outBtn.setAttribute('data-active', '');
      try { chrome.storage.local.set({ 'copy-ext:output-format': STATE.outputFormat }); }
      catch (_) { /* ignore */ }
      return;
    }
    if (psBtn) {
      e.preventDefault(); e.stopPropagation();
      const pseudo = psBtn.dataset.pseudo;
      if (STATE.activePseudos.has(pseudo)) STATE.activePseudos.delete(pseudo);
      else STATE.activePseudos.add(pseudo);
      const target = STATE.pinned || STATE.target;
      if (target) renderPseudoBody(target);
      psBtn.classList.toggle('is-active');
      return;
    }
    if (!actBtn) return;
    e.preventDefault();
    e.stopPropagation();
    const act = actBtn.getAttribute('data-act');
    const target = STATE.pinned || STATE.target;
    switch (act) {
      case 'copy-css': {
        const pseudo = actBtn.dataset.pseudo;
        if (pseudo && target) copyPseudoCssFor(target, pseudo);
        else if (target) copyCssFor(target);
        break;
      }
      case 'copy-html': if (target) copyHtmlOnlyFor(target); break;
      case 'copy-both': if (target) copyHtmlAndCssFor(target); break;
      case 'copy-full': copyFullPage(); break;
      case 'up': walkUp(); break;
      case 'down': walkDown(); break;
      case 'history': openHistoryPanel(); break;
      case 'close': deactivate(); break;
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
    const parent = el.parentElement || (el.getRootNode && el.getRootNode().host) || null;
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

    // Body — props with optional inline editing.
    STATE.tooltipBody.innerHTML = '';
    const frag = document.createDocumentFragment();
    const editable = STATE.mode === 'pinned';
    styles.forEach(([prop, value]) => {
      frag.appendChild(buildPropLine(prop, value, { editable, target: el }));
    });
    if (styles.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:#94a3b8;font-style:italic;padding:8px 0;';
      empty.textContent = 'No distinctive styles — element uses browser defaults.';
      frag.appendChild(empty);
    }
    STATE.tooltipBody.appendChild(frag);

    // Pseudo-class section: refresh counts on the toggles + render
    // any expanded sections.
    refreshPseudoToggles(el);
    renderPseudoBody(el);

    // Pinned hint
    const hintRole = root.querySelector('[data-role="hint"]');
    if (STATE.mode === 'pinned') {
      hintRole.innerHTML =
        'Pinned · <kbd>↑</kbd>/<kbd>↓</kbd> walk · <kbd>Space</kbd> unpin · click value to edit';
    } else {
      hintRole.innerHTML =
        'Click to copy · <kbd>Space</kbd> pin · <kbd>Esc</kbd> exit';
    }
  }

  function refreshPseudoToggles(el) {
    const data = cleaner.collectPseudoMatches(el, PSEUDO_LIST);
    STATE.pseudoCache = data;
    const buttons = STATE.tooltip.querySelectorAll('.copy-ext-pseudo-toggle');
    buttons.forEach(btn => {
      const p = btn.dataset.pseudo;
      const list = data[p];
      const ct = btn.querySelector('[data-role="ct"]');
      if (list && list.length) {
        btn.classList.add('has-rules');
        if (ct) ct.textContent = ' (' + list.length + ')';
      } else {
        btn.classList.remove('has-rules');
        btn.classList.remove('is-active');
        if (ct) ct.textContent = '';
        STATE.activePseudos.delete(p);
      }
      if (STATE.activePseudos.has(p)) btn.classList.add('is-active');
      else btn.classList.remove('is-active');
    });
  }

  function renderPseudoBody(el) {
    if (!STATE.pseudoBody) return;
    STATE.pseudoBody.innerHTML = '';
    if (!STATE.activePseudos.size) {
      STATE.pseudoBody.style.display = 'none';
      return;
    }
    const data = STATE.pseudoCache || cleaner.collectPseudoMatches(el, PSEUDO_LIST);
    const frag = document.createDocumentFragment();
    Array.from(STATE.activePseudos).forEach(p => {
      const list = data[p];
      if (!list || !list.length) return;
      const section = document.createElement('div');
      section.className = 'copy-ext-tt-pseudo-section';
      const head = document.createElement('div');
      head.className = 'copy-ext-tt-pseudo-head';
      head.innerHTML = `<span class="lbl">:${escapeHtml(p)}</span>` +
        `<button data-act="copy-css" data-pseudo="${escapeHtml(p)}" title="Copy these styles">copy</button>`;
      section.appendChild(head);
      list.forEach(([prop, value]) => {
        section.appendChild(buildPropLine(prop, value, { editable: false, pseudo: p }));
      });
      frag.appendChild(section);
    });
    STATE.pseudoBody.appendChild(frag);
    STATE.pseudoBody.style.display = STATE.activePseudos.size ? '' : 'none';
  }

  function buildPropLine(prop, value, opts) {
    opts = opts || {};
    const line = document.createElement('div');
    line.className = 'copy-ext-tt-prop';
    if (opts.pseudo) line.dataset.pseudo = opts.pseudo;
    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = prop;
    const colon = document.createTextNode(': ');
    const valWrap = document.createElement('span');
    valWrap.className = 'val';
    const display = css.rewriteColors(value, STATE.colorFormat);
    valWrap.appendChild(formatValue(prop, display));
    if (opts.editable && opts.target) {
      valWrap.contentEditable = 'plaintext-only';
      valWrap.spellcheck = false;
      valWrap.title = 'Click to edit · ↵ to apply · esc to revert';
      valWrap.dataset.original = value;
      valWrap.addEventListener('focus', () => {
        valWrap.dataset.original = value;
        // Replace tokenised swatched value with the raw text for editing.
        valWrap.textContent = display;
      }, true);
      valWrap.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); valWrap.blur(); }
        if (e.key === 'Escape') {
          e.preventDefault();
          valWrap.textContent = valWrap.dataset.original || '';
          valWrap.blur();
        }
      });
      valWrap.addEventListener('blur', () => {
        const newVal = valWrap.textContent.trim();
        if (newVal && newVal !== valWrap.dataset.original) {
          try {
            opts.target.style.setProperty(prop, newVal);
            showToast(`Applied ${prop}: ${newVal}`);
          } catch (_) {
            showToast(`Invalid value for ${prop}`, 'error');
            valWrap.textContent = valWrap.dataset.original || '';
            return;
          }
        }
        // Re-render to refresh swatches / tokens.
        const t = STATE.pinned || STATE.target;
        if (t) renderTooltipFor(t);
      });
    }
    const semi = document.createTextNode(';');
    line.appendChild(key);
    line.appendChild(colon);
    line.appendChild(valWrap);
    line.appendChild(semi);
    return line;
  }

  function formatValue(prop, displayValue) {
    const wrap = document.createElement('span');
    if (!displayValue) {
      wrap.textContent = '';
      return wrap;
    }
    const tokens = css.extractColorTokens(displayValue);
    if (tokens.length === 0) {
      wrap.textContent = displayValue;
      return wrap;
    }
    let cursor = 0;
    tokens.forEach(({ token, index, hex }) => {
      if (index > cursor) {
        wrap.appendChild(document.createTextNode(displayValue.slice(cursor, index)));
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
    if (cursor < displayValue.length) {
      wrap.appendChild(document.createTextNode(displayValue.slice(cursor)));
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
    let next = STATE.pinned.parentElement;
    if (!next && STATE.pinned.getRootNode) {
      const root = STATE.pinned.getRootNode();
      next = root && root.host ? root.host : null;
    }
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
    let next = STATE.pinned.firstElementChild;
    if (!next && STATE.pinned.shadowRoot) {
      next = STATE.pinned.shadowRoot.firstElementChild;
    }
    if (!next) return;
    if (isOurNode(next)) return;
    STATE.pinned = next;
    STATE.target = next;
    positionOverlayFor(next);
    renderTooltipFor(next);
    positionTooltipForPinned();
  }

  // ────────────────────────────────────────────────────────────────────
  // Copy actions (with output format + clipboard history)
  // ────────────────────────────────────────────────────────────────────

  function buildCssText(el) {
    const styles = cleaner.getAppliedStyles(el, STATE.options);
    const selector = css.labelFor(el) || el.tagName.toLowerCase();
    return css.renderInOutputFormat(STATE.outputFormat, selector, styles, {
      colorFormat: STATE.colorFormat
    });
  }

  function buildPseudoCssText(el, pseudo) {
    const data = STATE.pseudoCache || cleaner.collectPseudoMatches(el, PSEUDO_LIST);
    const styles = (data && data[pseudo]) || [];
    const baseSel = css.labelFor(el) || el.tagName.toLowerCase();
    const selector = `${baseSel}:${pseudo}`;
    return css.renderInOutputFormat(STATE.outputFormat, selector, styles, {
      colorFormat: STATE.colorFormat
    });
  }

  function copyCssFor(el) {
    const text = buildCssText(el);
    const label = css.labelFor(el) || el.tagName.toLowerCase();
    css.copyToClipboard(text).then(ok => {
      if (ok) css.pushHistory({ text, label, kind: STATE.outputFormat });
      showToast(ok ? `Copied ${STATE.outputFormat.toUpperCase()} for ${label}` : 'Copy failed',
        ok ? '' : 'error');
    });
  }

  function copyPseudoCssFor(el, pseudo) {
    const text = buildPseudoCssText(el, pseudo);
    const label = (css.labelFor(el) || el.tagName.toLowerCase()) + ':' + pseudo;
    css.copyToClipboard(text).then(ok => {
      if (ok) css.pushHistory({ text, label, kind: STATE.outputFormat });
      showToast(ok ? `Copied :${pseudo} styles for ${label}` : 'Copy failed',
        ok ? '' : 'error');
    });
  }

  function copyHtmlOnlyFor(el) {
    const html = css.getCleanHtml(el);
    css.copyToClipboard(html).then(ok => {
      if (ok) css.pushHistory({ text: html, label: css.labelFor(el), kind: 'html' });
      showToast(ok ? 'Copied HTML' : 'Copy failed', ok ? '' : 'error');
    });
  }

  function copyHtmlAndCssFor(el) {
    const data = exporter.exportElementAsHtmlCss(el);
    const out = css.rewriteColors(data.combined, STATE.colorFormat);
    copyHtmlAndCss({ ...data, combined: out }, css.labelFor(el));
  }

  function copyHtmlAndCss(data, label) {
    css.copyToClipboard(data.combined).then(ok => {
      if (ok) css.pushHistory({ text: data.combined, label: label || '', kind: 'html-css' });
      showToast(ok
        ? `Copied HTML+CSS${label ? ' for ' + label : ''}`
        : 'Copy failed', ok ? '' : 'error');
    });
  }

  function copyFullPage() {
    const data = exporter.exportFullPage();
    const out = css.rewriteColors(data.combined, STATE.colorFormat);
    css.copyToClipboard(out).then(ok => {
      if (ok) css.pushHistory({ text: out, label: 'full page', kind: 'html-css' });
      showToast(ok ? 'Copied full page HTML+CSS' : 'Copy failed', ok ? '' : 'error');
    });
  }

  // ────────────────────────────────────────────────────────────────────
  // Clipboard history panel
  // ────────────────────────────────────────────────────────────────────

  function openHistoryPanel() {
    css.getHistory().then(list => {
      let panel = document.getElementById('__copy_ext_history__');
      if (!panel) {
        panel = document.createElement('div');
        panel.id = '__copy_ext_history__';
        panel.addEventListener('click', onHistoryClick);
        document.documentElement.appendChild(panel);
      }
      panel.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'copy-ext-hist-head';
      head.innerHTML = `
        <span>Clipboard history (${list.length}/36)</span>
        <span style="flex:1"></span>
        <button data-act="history-clear" title="Clear all">Clear</button>
      `;
      panel.appendChild(head);

      // Close × button is positioned ABSOLUTELY on the panel itself (not
      // inside the head flex row) — that way nothing can overlap it and
      // it's always at the top of the stacking context. Bind handlers on
      // pointerdown (fires earlier than click and is impossible for the
      // page to suppress) AND mousedown AND click for triple-redundancy.
      const closeBtn = document.createElement('button');
      closeBtn.className = 'is-close copy-ext-hist-close-abs';
      closeBtn.type = 'button';
      closeBtn.setAttribute('data-act', 'history-close');
      closeBtn.setAttribute('title', 'Close (Esc)');
      closeBtn.setAttribute('aria-label', 'Close clipboard history');
      closeBtn.textContent = '×';
      const closeHandler = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        closeHistoryPanel();
      };
      closeBtn.addEventListener('pointerdown', closeHandler, true);
      closeBtn.addEventListener('mousedown', closeHandler, true);
      closeBtn.addEventListener('click', closeHandler, true);
      panel.appendChild(closeBtn);
      const body = document.createElement('div');
      body.className = 'copy-ext-hist-body';
      if (list.length === 0) {
        body.innerHTML = '<div class="copy-ext-hist-empty">Nothing copied yet — try Click on an element.</div>';
      } else {
        list.forEach(entry => {
          const row = document.createElement('div');
          row.className = 'copy-ext-hist-entry';
          const when = new Date(entry.ts || Date.now());
          const meta = document.createElement('div');
          meta.className = 'copy-ext-hist-meta';
          meta.innerHTML = `
            <span class="kind">${escapeHtml(entry.kind || 'css')}</span>
            <span class="lbl">${escapeHtml(entry.label || '')}</span>
            <span class="ago">${timeAgo(when)}</span>
          `;
          const preview = document.createElement('pre');
          preview.className = 'copy-ext-hist-preview';
          preview.textContent = (entry.text || '').slice(0, 240);
          const actions = document.createElement('div');
          actions.className = 'copy-ext-hist-actions';
          const restore = document.createElement('button');
          restore.dataset.act = 'history-restore';
          restore.dataset.text = entry.text || '';
          restore.textContent = 'Restore';
          actions.appendChild(restore);
          row.appendChild(meta);
          row.appendChild(preview);
          row.appendChild(actions);
          body.appendChild(row);
        });
      }
      panel.appendChild(body);
      panel.style.display = 'flex';
    });
  }

  function onHistoryClick(e) {
    e.stopPropagation();
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'history-close') closeHistoryPanel();
    else if (act === 'history-clear') css.clearHistory().then(() => openHistoryPanel());
    else if (act === 'history-restore') {
      const text = btn.dataset.text;
      if (text != null) {
        css.copyToClipboard(text).then(ok =>
          showToast(ok ? 'Restored to clipboard' : 'Copy failed', ok ? '' : 'error'));
      }
    }
  }

  function closeHistoryPanel() {
    const panel = document.getElementById('__copy_ext_history__');
    if (panel) panel.style.display = 'none';
  }

  function timeAgo(date) {
    const sec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (sec < 60) return sec + 's ago';
    if (sec < 3600) return Math.floor(sec / 60) + 'm ago';
    if (sec < 86400) return Math.floor(sec / 3600) + 'h ago';
    return Math.floor(sec / 86400) + 'd ago';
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
      el.closest('#__copy_ext_history__') ||
      el.closest('#__copy_ext_toast__') ||
      el.closest('#__copy_ext_baseline_iframe__')
    );
  }

  function notifyState() {
    try {
      chrome.runtime.sendMessage({ type: 'copy-ext:state', mode: STATE.mode });
    } catch (_) { /* extension context may be invalid */ }
  }

  function applyOutputFormat(format) {
    const allowed = ['css', 'scss', 'styled', 'js', 'tailwind'];
    if (!allowed.includes(format)) return;
    STATE.outputFormat = format;
    if (STATE.tooltip) {
      STATE.tooltip.querySelectorAll('[data-out]').forEach(b => {
        if (b.dataset.out === format) b.setAttribute('data-active', '');
        else b.removeAttribute('data-active');
      });
    }
  }

  function applyColorFormat(format) {
    const allowed = ['rgb', 'hex', 'hsl', 'oklch'];
    if (!allowed.includes(format)) return;
    STATE.colorFormat = format;
    if (STATE.tooltip) {
      STATE.tooltip.querySelectorAll('[data-fmt]').forEach(b => {
        if (b.dataset.fmt === format) b.setAttribute('data-active', '');
        else b.removeAttribute('data-active');
      });
    }
    const t = STATE.pinned || STATE.target;
    if (t && STATE.tooltip && STATE.tooltip.style.display !== 'none') renderTooltipFor(t);
  }

  // Restore previously chosen output format on load.
  try {
    chrome.storage.local.get({ 'copy-ext:output-format': 'css' }, (data) => {
      STATE.outputFormat = data['copy-ext:output-format'] || 'css';
      if (STATE.tooltip) {
        STATE.tooltip.querySelectorAll('[data-out]').forEach(b => {
          if (b.dataset.out === STATE.outputFormat) b.setAttribute('data-active', '');
          else b.removeAttribute('data-active');
        });
      }
    });
  } catch (_) { /* ignore */ }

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
          if (ok) css.pushHistory({ text: css.getCleanHtml(document.documentElement), label: 'page HTML', kind: 'html' });
          showToast(ok ? 'Copied page HTML' : 'Copy failed', ok ? '' : 'error');
          sendResponse({ ok });
        });
        return true;
      case 'copy-ext:set-options':
        Object.assign(STATE.options, msg.options || {});
        if (cleaner.clearCache) cleaner.clearCache();
        sendResponse({ ok: true });
        return true;
      case 'copy-ext:set-output-format':
        if (msg.format) applyOutputFormat(msg.format);
        sendResponse({ ok: true });
        return true;
      case 'copy-ext:set-color-format':
        if (msg.format) applyColorFormat(msg.format);
        sendResponse({ ok: true });
        return true;
      case 'copy-ext:set-format':
        if (msg.payload && msg.payload.outputFormat) applyOutputFormat(msg.payload.outputFormat);
        if (msg.payload && msg.payload.colorFormat) applyColorFormat(msg.payload.colorFormat);
        sendResponse({ ok: true });
        return true;
      case 'copy-ext:clipboard-write':
        if (msg.text != null) {
          css.copyToClipboard(msg.text).then(ok => sendResponse({ ok }));
          return true;
        }
        sendResponse({ ok: false });
        return true;
      case 'copy-ext:open-history':
        ensureUI();
        openHistoryPanel();
        sendResponse({ ok: true });
        return true;
    }
    return false;
  });

  // ────────────────────────────────────────────────────────────────────
  // Global hotkey fallback — Chrome's chrome.commands API can fail to
  // bind on first install (suggested_key conflicts with another extension,
  // user-level overrides, etc). Mirroring the bindings here in a
  // capture-phase document listener guarantees Alt+Shift+C / Alt+Shift+A
  // work regardless. When chrome.commands DOES fire, the page never sees
  // the keystroke so this listener is silently a no-op — no double toggle.
  // ────────────────────────────────────────────────────────────────────
  function onGlobalHotkey(e) {
    if (!e.altKey || !e.shiftKey) return;
    if (e.ctrlKey || e.metaKey) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'c' || e.code === 'KeyC') {
      e.preventDefault();
      e.stopPropagation();
      if (STATE.mode === 'inspect' || STATE.mode === 'pinned') deactivate();
      else activate('inspect');
    } else if (k === 'a' || e.code === 'KeyA') {
      e.preventDefault();
      e.stopPropagation();
      if (STATE.mode === 'area') deactivate();
      else activate('area');
    }
  }
  document.addEventListener('keydown', onGlobalHotkey, true);

  window.__CopyExtInspector = {
    activate,
    deactivate,
    copyFullPage,
    openHistoryPanel
  };
})();
