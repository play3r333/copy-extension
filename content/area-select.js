/* Copy — Area Select
 * Drag a rectangle on the page to capture every element fully inside it.
 * On release we hand the captured root + element list to the exporter.
 */
(function () {
  'use strict';

  const STATE = {
    active: false,
    startX: 0,
    startY: 0,
    rect: null,
    label: null,
    hint: null,
    onComplete: null
  };

  function ensureNodes() {
    if (!STATE.rect) {
      STATE.rect = document.createElement('div');
      STATE.rect.id = '__copy_ext_area__';
    }
    if (!STATE.label) {
      STATE.label = document.createElement('div');
      STATE.label.id = '__copy_ext_area_label__';
    }
    if (!STATE.hint) {
      STATE.hint = document.createElement('div');
      STATE.hint.id = '__copy_ext_area_hint__';
      STATE.hint.innerHTML =
        'Drag to select an area · <kbd>Esc</kbd> cancel · ' +
        '<kbd>Enter</kbd> copy HTML+CSS · <kbd>Shift</kbd>+<kbd>Enter</kbd> copy HTML only';
    }
  }

  function start(onComplete) {
    if (STATE.active) return;
    STATE.active = true;
    STATE.onComplete = onComplete || function () {};
    ensureNodes();
    document.documentElement.classList.add('__copy_ext_area_select__');
    document.documentElement.appendChild(STATE.hint);

    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
  }

  function stop() {
    if (!STATE.active) return;
    STATE.active = false;
    document.documentElement.classList.remove('__copy_ext_area_select__');
    document.removeEventListener('mousedown', onMouseDown, true);
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mouseup', onMouseUp, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onScroll, true);
    [STATE.rect, STATE.label, STATE.hint].forEach(n => n && n.parentNode && n.parentNode.removeChild(n));
  }

  function onScroll() {
    // Cancel selection on scroll — coords would shift inconsistently.
    if (STATE.startX !== null) cancelDrag();
  }

  function cancelDrag() {
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mouseup', onMouseUp, true);
    if (STATE.rect.parentNode) STATE.rect.remove();
    if (STATE.label.parentNode) STATE.label.remove();
  }

  function onMouseDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    STATE.startX = e.clientX;
    STATE.startY = e.clientY;
    STATE.rect.style.left = e.clientX + 'px';
    STATE.rect.style.top = e.clientY + 'px';
    STATE.rect.style.width = '0px';
    STATE.rect.style.height = '0px';
    STATE.label.textContent = '0 × 0';
    STATE.label.style.left = (e.clientX + 8) + 'px';
    STATE.label.style.top = (e.clientY + 12) + 'px';
    document.documentElement.appendChild(STATE.rect);
    document.documentElement.appendChild(STATE.label);
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mouseup', onMouseUp, true);
  }

  function onMouseMove(e) {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, STATE.startX);
    const y = Math.min(e.clientY, STATE.startY);
    const w = Math.abs(e.clientX - STATE.startX);
    const h = Math.abs(e.clientY - STATE.startY);
    STATE.rect.style.left = x + 'px';
    STATE.rect.style.top = y + 'px';
    STATE.rect.style.width = w + 'px';
    STATE.rect.style.height = h + 'px';
    STATE.label.textContent = `${Math.round(w)} × ${Math.round(h)}`;
    STATE.label.style.left = (x + 4) + 'px';
    STATE.label.style.top = (y + h + 4) + 'px';
  }

  function onMouseUp(e) {
    e.preventDefault();
    e.stopPropagation();
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mouseup', onMouseUp, true);

    const left = parseFloat(STATE.rect.style.left);
    const top = parseFloat(STATE.rect.style.top);
    const width = parseFloat(STATE.rect.style.width);
    const height = parseFloat(STATE.rect.style.height);

    // Clean up visual elements before computing — we don't want our
    // own overlay nodes to be picked up by the rect query.
    STATE.rect.remove();
    STATE.label.remove();

    if (width < 6 || height < 6) {
      // Effectively a click — cancel.
      stop();
      return;
    }

    const elements = elementsInRect(left, top, width, height);
    if (elements.length === 0) {
      stop();
      STATE.onComplete({ ok: false, reason: 'no-elements' });
      return;
    }

    const root = lowestCommonAncestor(elements);
    stop();
    STATE.onComplete({
      ok: true,
      root,
      elements,
      rect: { left, top, width, height }
    });
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      stop();
      STATE.onComplete({ ok: false, reason: 'cancelled' });
    }
  }

  // ────────────────────────────────────────────────────────────────────

  function elementsInRect(left, top, width, height) {
    const right = left + width;
    const bottom = top + height;
    const seen = new Set();
    const result = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.id && node.id.startsWith('__copy_ext_')) return NodeFilter.FILTER_REJECT;
        const tag = node.tagName.toLowerCase();
        if (tag === 'script' || tag === 'noscript' || tag === 'style' || tag === 'link') {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let node = walker.currentNode;
    while ((node = walker.nextNode())) {
      const r = node.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      // Element must be at least partly inside the rect
      const intersect =
        r.right > left && r.left < right &&
        r.bottom > top && r.top < bottom;
      if (!intersect) continue;
      // For the cleanest output, prefer fully contained elements.
      const fullyInside =
        r.left >= left - 1 && r.top >= top - 1 &&
        r.right <= right + 1 && r.bottom <= bottom + 1;
      if (fullyInside) {
        result.push(node);
        seen.add(node);
      }
    }
    return result;
  }

  function lowestCommonAncestor(nodes) {
    if (!nodes.length) return document.body;
    if (nodes.length === 1) return nodes[0];
    let ancestor = nodes[0];
    for (let i = 1; i < nodes.length; i++) {
      ancestor = pairwiseLCA(ancestor, nodes[i]);
      if (!ancestor) return document.body;
    }
    return ancestor;
  }

  function pairwiseLCA(a, b) {
    const aChain = [];
    let n = a;
    while (n) { aChain.push(n); n = n.parentElement; }
    n = b;
    while (n) {
      if (aChain.includes(n)) return n;
      n = n.parentElement;
    }
    return document.body;
  }

  window.__CopyExtAreaSelect = { start, stop, isActive: () => STATE.active };
})();
