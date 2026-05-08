/* Copy — CSS / HTML utilities
 * Pretty-printers, color helpers, selector builders and HTML extractors
 * used by the inspector, area-select and full-page exporters.
 */
(function () {
  'use strict';

  // ────────────────────────────────────────────────────────────────────
  // Selector helpers
  // ────────────────────────────────────────────────────────────────────

  function escapeCss(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  // Short, human-friendly label like "h5 .feature-title"
  function labelFor(el) {
    if (!el || el.nodeType !== 1) return '';
    const tag = el.tagName.toLowerCase();
    const cls = (el.getAttribute('class') || '')
      .split(/\s+/)
      .filter(Boolean)
      .filter(c => !c.startsWith('__copy_ext_'))
      .slice(0, 2)
      .map(c => '.' + c)
      .join('');
    const id = el.id ? '#' + el.id : '';
    return `${tag}${id}${cls}`;
  }

  // Unique-ish CSS selector for an element, used when we need to
  // attach extracted styles to a recreated DOM tree.
  function uniqueSelectorFor(el, scope) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) return '#' + el.id;
    const path = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== scope && node !== document.documentElement) {
      let part = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (parent) {
        const sameTag = Array.from(parent.children)
          .filter(c => c.tagName === node.tagName);
        if (sameTag.length > 1) {
          const idx = sameTag.indexOf(node) + 1;
          part += `:nth-of-type(${idx})`;
        }
      }
      path.unshift(part);
      node = node.parentElement;
    }
    return path.join(' > ');
  }

  // ────────────────────────────────────────────────────────────────────
  // Color helpers
  // ────────────────────────────────────────────────────────────────────

  const COLOR_PROPS = new Set([
    'color', 'background-color', 'border-color',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'outline-color', 'caret-color', 'fill', 'stroke', 'column-rule-color',
    'text-decoration-color', 'text-emphasis-color', 'accent-color'
  ]);

  function isColorish(prop, value) {
    if (COLOR_PROPS.has(prop)) return true;
    return /\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\s*\(|#[0-9a-fA-F]{3,8}\b/.test(value);
  }

  function rgbToHex(r, g, b, a) {
    const toHex = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    let hex = '#' + toHex(r) + toHex(g) + toHex(b);
    if (a !== undefined && a < 1) hex += toHex(a * 255);
    return hex.toLowerCase();
  }

  function parseRgb(input) {
    const m = input.match(/rgba?\(\s*([-\d.]+)\s*,?\s*([-\d.]+)\s*,?\s*([-\d.]+)(?:\s*[,/]\s*([-\d.%]+))?\s*\)/i);
    if (!m) return null;
    const r = parseFloat(m[1]);
    const g = parseFloat(m[2]);
    const b = parseFloat(m[3]);
    let a = 1;
    if (m[4]) {
      a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    }
    return { r, g, b, a };
  }

  // Walk a value string and, for each color token, return [{token, hex}]
  function extractColorTokens(value) {
    const tokens = [];
    const re = /(rgba?\([^)]+\))|(hsla?\([^)]+\))|(#[0-9a-fA-F]{3,8})/gi;
    let m;
    while ((m = re.exec(value)) !== null) {
      const token = m[0];
      let hex = null;
      if (token.startsWith('#')) {
        hex = normalizeHex(token);
      } else if (/^rgba?/i.test(token)) {
        const parsed = parseRgb(token);
        if (parsed) hex = rgbToHex(parsed.r, parsed.g, parsed.b, parsed.a);
      } else if (/^hsla?/i.test(token)) {
        // browsers serialise computed colors as rgb(); hsl tokens here are rare,
        // but we'll fall back to a temporary span to resolve them.
        hex = resolveColorToHex(token);
      }
      tokens.push({ token, index: m.index, hex });
    }
    return tokens;
  }

  function normalizeHex(hex) {
    let h = hex.replace('#', '').toLowerCase();
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (h.length === 4) h = h.split('').map(c => c + c).join('');
    return '#' + h;
  }

  function resolveColorToHex(value) {
    const probe = document.createElement('span');
    probe.style.cssText = `color: ${value} !important;`;
    document.body.appendChild(probe);
    const c = window.getComputedStyle(probe).color;
    probe.remove();
    const parsed = parseRgb(c);
    if (!parsed) return null;
    return rgbToHex(parsed.r, parsed.g, parsed.b, parsed.a);
  }

  // ────────────────────────────────────────────────────────────────────
  // Pretty CSS rendering
  // ────────────────────────────────────────────────────────────────────

  function renderCssBlock(selector, styleEntries, options) {
    options = options || {};
    const indent = options.indent || '  ';
    const lines = [];
    lines.push(`${selector} {`);
    styleEntries.forEach(([prop, value]) => {
      lines.push(`${indent}${prop}: ${value};`);
    });
    lines.push('}');
    return lines.join('\n');
  }

  function renderInlineCss(styleEntries) {
    return styleEntries.map(([p, v]) => `${p}: ${v};`).join(' ');
  }

  // ────────────────────────────────────────────────────────────────────
  // HTML extraction
  // ────────────────────────────────────────────────────────────────────

  // Skip these tags entirely when copying HTML — they're noise.
  const SKIP_TAGS = new Set(['script', 'noscript', 'template']);

  // Strip only Copy-extension internal markers from copied HTML.
  function cleanAttributes(node) {
    if (!node || node.nodeType !== 1) return;
    Array.from(node.attributes).forEach(attr => {
      if (attr.name === 'class') {
        const cleaned = attr.value
          .split(/\s+/)
          .filter(c => c && !c.startsWith('__copy_ext_'))
          .join(' ');
        if (cleaned) node.setAttribute('class', cleaned);
        else node.removeAttribute('class');
      }
      if (attr.name.startsWith('data-copy-ext')) node.removeAttribute(attr.name);
    });
  }

  function cloneForExport(root) {
    const clone = root.cloneNode(true);
    // Walk and prune script/style/etc and our own markers
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_ELEMENT);
    const toRemove = [];
    let cur = walker.currentNode;
    cleanAttributes(cur);
    while ((cur = walker.nextNode())) {
      if (SKIP_TAGS.has(cur.tagName.toLowerCase())) {
        toRemove.push(cur);
        continue;
      }
      if (cur.id === '__copy_ext_overlay__' ||
          cur.id === '__copy_ext_tooltip__' ||
          cur.id === '__copy_ext_area__' ||
          cur.id === '__copy_ext_baseline_iframe__' ||
          cur.id === '__copy_ext_toast__') {
        toRemove.push(cur);
        continue;
      }
      cleanAttributes(cur);
    }
    toRemove.forEach(n => n.remove());
    return clone;
  }

  function indentHtml(html) {
    // Lightweight HTML pretty-printer. Not perfect for inline elements but
    // good enough for human + AI consumption.
    const VOID = new Set([
      'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
      'link', 'meta', 'param', 'source', 'track', 'wbr'
    ]);
    const tokens = [];
    const re = /<\/?[^>]+>|[^<]+/g;
    let m;
    while ((m = re.exec(html)) !== null) tokens.push(m[0]);
    let depth = 0;
    const out = [];
    tokens.forEach(tok => {
      const trimmed = tok.trim();
      if (!trimmed) return;
      if (/^<\//.test(trimmed)) {
        depth = Math.max(0, depth - 1);
        out.push('  '.repeat(depth) + trimmed);
      } else if (/^<[^!?][^>]*\/>$/.test(trimmed)) {
        out.push('  '.repeat(depth) + trimmed);
      } else if (/^<[^!?][^>]*>$/.test(trimmed)) {
        const tagName = (trimmed.match(/^<([a-zA-Z][\w-]*)/) || [])[1] || '';
        out.push('  '.repeat(depth) + trimmed);
        if (!VOID.has(tagName.toLowerCase())) depth++;
      } else if (/^<!/.test(trimmed)) {
        out.push('  '.repeat(depth) + trimmed);
      } else {
        out.push('  '.repeat(depth) + trimmed);
      }
    });
    return out.join('\n');
  }

  function getCleanHtml(el) {
    const clone = cloneForExport(el);
    return indentHtml(clone.outerHTML);
  }

  function getCleanInnerHtml(el) {
    const clone = cloneForExport(el);
    return indentHtml(clone.innerHTML);
  }

  // ────────────────────────────────────────────────────────────────────
  // Style sheet aggregation for full-page / region exports
  // ────────────────────────────────────────────────────────────────────

  function collectAppliedRules(rootEl) {
    // Returns CSS text containing every rule that matches at least one
    // descendant of rootEl. Cross-origin sheets are skipped silently.
    const out = [];
    const seen = new Set();
    const elements = [rootEl, ...rootEl.querySelectorAll('*')];

    Array.from(document.styleSheets).forEach(sheet => {
      let rules;
      try { rules = sheet.cssRules; } catch (_) { return; }
      if (!rules) return;
      Array.from(rules).forEach(rule => walkRule(rule, elements, out, seen));
    });

    return out.join('\n');
  }

  function walkRule(rule, elements, out, seen) {
    if (rule.type === CSSRule.STYLE_RULE) {
      const sel = rule.selectorText || '';
      // Try to find at least one matching element. Some pseudo selectors
      // throw on querySelector, so wrap in try/catch.
      const cleaned = sel.split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0)
        .filter(s => {
          const stripped = s.replace(/::[\w-]+(\([^)]*\))?/g, '')
                             .replace(/:[\w-]+(\([^)]*\))?/g, '');
          if (!stripped) return true;
          try {
            return elements.some(el => el.matches && el.matches(stripped));
          } catch (_) {
            return false;
          }
        });
      if (cleaned.length === 0) return;
      const key = cleaned.join(', ') + '|' + rule.style.cssText;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(`${cleaned.join(', ')} { ${rule.style.cssText} }`);
    } else if (rule.type === CSSRule.MEDIA_RULE || rule.type === CSSRule.SUPPORTS_RULE) {
      const inner = [];
      const innerSeen = new Set();
      Array.from(rule.cssRules).forEach(r => walkRule(r, elements, inner, innerSeen));
      if (inner.length > 0) {
        const header = rule.type === CSSRule.MEDIA_RULE
          ? `@media ${rule.media.mediaText}`
          : `@supports ${rule.conditionText}`;
        out.push(`${header} {\n  ${inner.join('\n  ')}\n}`);
      }
    } else if (rule.type === CSSRule.KEYFRAMES_RULE) {
      out.push(rule.cssText);
    } else if (rule.type === CSSRule.FONT_FACE_RULE) {
      out.push(rule.cssText);
    }
  }

  // ────────────────────────────────────────────────────────────────────
  // Clipboard helpers
  // ────────────────────────────────────────────────────────────────────

  function copyToClipboard(text) {
    return new Promise(resolve => {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
          () => resolve(true),
          () => resolve(fallbackCopy(text))
        );
      } else {
        resolve(fallbackCopy(text));
      }
    });
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  window.__CopyExtCss = {
    escapeCss,
    labelFor,
    uniqueSelectorFor,
    isColorish,
    extractColorTokens,
    resolveColorToHex,
    normalizeHex,
    renderCssBlock,
    renderInlineCss,
    getCleanHtml,
    getCleanInnerHtml,
    cloneForExport,
    indentHtml,
    collectAppliedRules,
    copyToClipboard
  };
})();
