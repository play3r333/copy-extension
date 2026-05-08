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

  // Color space conversions used by the format toggle.
  function rgbToHsl(r, g, b, a) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = ((g - b) / d) + (g < b ? 6 : 0); break;
        case g: h = ((b - r) / d) + 2; break;
        default: h = ((r - g) / d) + 4;
      }
      h *= 60;
    }
    const H = Math.round(h);
    const S = Math.round(s * 100);
    const L = Math.round(l * 100);
    if (a !== undefined && a < 1) return `hsla(${H}, ${S}%, ${L}%, ${a.toFixed(3).replace(/\.?0+$/, '')})`;
    return `hsl(${H}, ${S}%, ${L}%)`;
  }

  // sRGB → Oklch (approximate, ignoring gamut). Values rounded to keep the
  // output readable rather than mathematically exact.
  function rgbToOklch(r, g, b, a) {
    const srgb = [r, g, b].map(v => v / 255);
    const lin = srgb.map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    const l = 0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2];
    const m = 0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2];
    const s = 0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2];
    const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
    const okL = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
    const okA = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
    const okB = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;
    const C = Math.sqrt(okA * okA + okB * okB);
    let H = (Math.atan2(okB, okA) * 180) / Math.PI;
    if (H < 0) H += 360;
    const Lp = (okL * 100).toFixed(1).replace(/\.0$/, '');
    const Cp = C.toFixed(3).replace(/\.?0+$/, '');
    const Hp = H.toFixed(1).replace(/\.0$/, '');
    if (a !== undefined && a < 1) return `oklch(${Lp}% ${Cp} ${Hp} / ${a.toFixed(3).replace(/\.?0+$/, '')})`;
    return `oklch(${Lp}% ${Cp} ${Hp})`;
  }

  // Convert a color token to the requested format. format ∈ rgb|hex|hsl|oklch.
  function convertColor(token, format) {
    if (!token) return token;
    let parsed = null;
    if (token.startsWith('#')) {
      const norm = normalizeHex(token).slice(1);
      parsed = {
        r: parseInt(norm.slice(0, 2), 16),
        g: parseInt(norm.slice(2, 4), 16),
        b: parseInt(norm.slice(4, 6), 16),
        a: norm.length === 8 ? parseInt(norm.slice(6, 8), 16) / 255 : 1
      };
    } else if (/^rgba?/i.test(token)) {
      parsed = parseRgb(token);
    } else {
      // hsl, lab, etc — round-trip via the browser
      const probe = document.createElement('span');
      probe.style.cssText = `color: ${token} !important;`;
      document.body.appendChild(probe);
      const c = window.getComputedStyle(probe).color;
      probe.remove();
      parsed = parseRgb(c);
    }
    if (!parsed) return token;
    const { r, g, b, a } = parsed;
    if (format === 'hex') return rgbToHex(r, g, b, a);
    if (format === 'hsl') return rgbToHsl(r, g, b, a);
    if (format === 'oklch') return rgbToOklch(r, g, b, a);
    // 'rgb' — emit canonical form
    if (a !== undefined && a < 1) {
      return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${(+a.toFixed(3)) + ''})`;
    }
    return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  }

  function rewriteColors(value, format) {
    if (!format || format === 'rgb' || !value) return value;
    const tokens = extractColorTokens(value);
    if (!tokens.length) return value;
    let out = '';
    let cursor = 0;
    tokens.forEach(({ token, index }) => {
      out += value.slice(cursor, index);
      out += convertColor(token, format);
      cursor = index + token.length;
    });
    out += value.slice(cursor);
    return out;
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
  // Output format helpers — CSS, SCSS, styled-components, JS object,
  // best-effort Tailwind. The caller selects which format to emit when
  // copying to clipboard.
  // ────────────────────────────────────────────────────────────────────

  function kebabToCamel(s) {
    return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()).replace(/^-+/, '');
  }

  function renderInOutputFormat(format, selectorOrLabel, styleEntries, opts) {
    opts = opts || {};
    const colorFormat = opts.colorFormat || 'rgb';
    const cleaned = styleEntries.map(([p, v]) => [p, rewriteColors(v, colorFormat)]);
    switch (format) {
      case 'scss':
        return renderCssBlock(selectorOrLabel, cleaned, { indent: '  ' });
      case 'styled': {
        // styled-components: styled.tag`\n  prop: value;\n`
        const tag = (selectorOrLabel.match(/^[a-zA-Z][\w-]*/) || ['div'])[0];
        const inner = cleaned.map(([p, v]) => `  ${p}: ${v};`).join('\n');
        const name = (() => {
          const cls = selectorOrLabel.match(/\.[\w-]+/);
          if (cls) return kebabToCamel(cls[0].slice(1)).replace(/^[a-z]/, m => m.toUpperCase());
          return tag.replace(/^[a-z]/, m => m.toUpperCase());
        })();
        return `const ${name} = styled.${tag}\`\n${inner}\n\`;`;
      }
      case 'js': {
        const inner = cleaned.map(([p, v]) => `  ${kebabToCamel(p)}: ${JSON.stringify(v)}`).join(',\n');
        return `{\n${inner}\n}`;
      }
      case 'tailwind':
        return renderTailwind(cleaned);
      case 'css':
      default:
        return renderCssBlock(selectorOrLabel, cleaned);
    }
  }

  // Best-effort CSS → Tailwind class translation. Falls back to a
  // `[prop:value]` arbitrary class for anything unmapped — Tailwind v3+
  // accepts these so the output is always valid input for a Tailwind
  // build.
  function renderTailwind(styleEntries) {
    const out = [];
    const arbitrary = [];
    styleEntries.forEach(([p, v]) => {
      const cls = mapToTailwind(p, v);
      if (cls) out.push(cls);
      else arbitrary.push(`[${p}:${v.replace(/\s+/g, '_')}]`);
    });
    return [...out, ...arbitrary].join(' ');
  }

  function mapToTailwind(prop, value) {
    const v = value.trim();
    const SPACING = {
      '0px': '0', '2px': '0.5', '4px': '1', '6px': '1.5', '8px': '2', '10px': '2.5',
      '12px': '3', '14px': '3.5', '16px': '4', '20px': '5', '24px': '6', '28px': '7',
      '32px': '8', '36px': '9', '40px': '10', '44px': '11', '48px': '12', '56px': '14',
      '64px': '16', '80px': '20', '96px': '24', '128px': '32', '160px': '40',
      '192px': '48', '224px': '56', '256px': '64'
    };
    const FONT_WEIGHT = {
      '100': 'thin', '200': 'extralight', '300': 'light', '400': 'normal',
      '500': 'medium', '600': 'semibold', '700': 'bold', '800': 'extrabold', '900': 'black'
    };
    if (prop === 'display') {
      if (v === 'block') return 'block';
      if (v === 'inline-block') return 'inline-block';
      if (v === 'inline') return 'inline';
      if (v === 'flex') return 'flex';
      if (v === 'inline-flex') return 'inline-flex';
      if (v === 'grid') return 'grid';
      if (v === 'inline-grid') return 'inline-grid';
      if (v === 'none') return 'hidden';
    }
    if (prop === 'flex-direction') {
      return { 'row': 'flex-row', 'row-reverse': 'flex-row-reverse', 'column': 'flex-col', 'column-reverse': 'flex-col-reverse' }[v];
    }
    if (prop === 'justify-content') {
      return { 'flex-start': 'justify-start', 'center': 'justify-center', 'flex-end': 'justify-end', 'space-between': 'justify-between', 'space-around': 'justify-around', 'space-evenly': 'justify-evenly' }[v];
    }
    if (prop === 'align-items') {
      return { 'flex-start': 'items-start', 'center': 'items-center', 'flex-end': 'items-end', 'baseline': 'items-baseline', 'stretch': 'items-stretch' }[v];
    }
    if (prop === 'text-align') {
      return { 'left': 'text-left', 'center': 'text-center', 'right': 'text-right', 'justify': 'text-justify' }[v];
    }
    if (prop === 'font-weight' && FONT_WEIGHT[v]) return 'font-' + FONT_WEIGHT[v];
    if (prop === 'opacity') {
      const n = Math.round(parseFloat(v) * 100);
      if (!isNaN(n)) return 'opacity-' + n;
    }
    if (prop === 'border-radius') {
      const r = { '0px': 'rounded-none', '2px': 'rounded-sm', '4px': 'rounded', '6px': 'rounded-md', '8px': 'rounded-lg', '12px': 'rounded-xl', '16px': 'rounded-2xl', '24px': 'rounded-3xl', '9999px': 'rounded-full' }[v];
      if (r) return r;
    }
    if (['margin', 'padding'].includes(prop)) {
      const key = prop === 'margin' ? 'm' : 'p';
      if (SPACING[v]) return key + '-' + SPACING[v];
    }
    if (['margin-top', 'margin-bottom', 'margin-left', 'margin-right',
         'padding-top', 'padding-bottom', 'padding-left', 'padding-right'].includes(prop)) {
      const sideKey = prop[0] + (prop.endsWith('top') ? 't' : prop.endsWith('right') ? 'r' : prop.endsWith('bottom') ? 'b' : 'l');
      if (SPACING[v]) return sideKey + '-' + SPACING[v];
    }
    if (prop === 'gap' && SPACING[v]) return 'gap-' + SPACING[v];
    if (prop === 'width') {
      if (v === '100%') return 'w-full';
      if (v === 'auto') return 'w-auto';
      if (SPACING[v]) return 'w-' + SPACING[v];
    }
    if (prop === 'height') {
      if (v === '100%') return 'h-full';
      if (v === 'auto') return 'h-auto';
      if (SPACING[v]) return 'h-' + SPACING[v];
    }
    if (prop === 'position') {
      return { 'relative': 'relative', 'absolute': 'absolute', 'fixed': 'fixed', 'sticky': 'sticky', 'static': 'static' }[v];
    }
    if (prop === 'cursor') {
      const c = { 'pointer': 'cursor-pointer', 'default': 'cursor-default', 'wait': 'cursor-wait', 'text': 'cursor-text', 'move': 'cursor-move', 'not-allowed': 'cursor-not-allowed' }[v];
      if (c) return c;
    }
    return null;
  }

  // ────────────────────────────────────────────────────────────────────
  // Clipboard history (last N entries) — persisted via chrome.storage.
  // ────────────────────────────────────────────────────────────────────

  const HISTORY_KEY = 'copy-ext:history';
  const HISTORY_LIMIT = 12;

  function pushHistory(entry) {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get({ [HISTORY_KEY]: [] }, (data) => {
          const list = (data[HISTORY_KEY] || []).filter(e => e && e.text);
          list.unshift({
            text: entry.text,
            label: entry.label || '',
            kind: entry.kind || 'css',
            origin: location.host,
            url: location.href,
            ts: Date.now()
          });
          while (list.length > HISTORY_LIMIT) list.pop();
          chrome.storage.local.set({ [HISTORY_KEY]: list }, () => resolve(list));
        });
      } catch (_) { resolve([]); }
    });
  }

  function getHistory() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get({ [HISTORY_KEY]: [] }, data => resolve(data[HISTORY_KEY] || []));
      } catch (_) { resolve([]); }
    });
  }

  function clearHistory() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.set({ [HISTORY_KEY]: [] }, () => resolve(true));
      } catch (_) { resolve(false); }
    });
  }

  // ────────────────────────────────────────────────────────────────────
  // Shadow-DOM helpers — used by the element walker so the inspector can
  // pierce open shadow roots when picking a target or collecting styles.
  // ────────────────────────────────────────────────────────────────────

  function deepElementFromPoint(x, y) {
    let node = document.elementFromPoint(x, y);
    let guard = 0;
    while (node && node.shadowRoot && guard < 16) {
      const inner = node.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === node) break;
      node = inner;
      guard++;
    }
    return node;
  }

  // BFS-walk every shadow root reachable from the document and yield the
  // CSSStyleSheet objects they contribute. Falls back silently on closed
  // shadow roots, which we cannot see from JS.
  function collectAllStyleSheets() {
    const sheets = Array.from(document.styleSheets);
    const queue = [document];
    while (queue.length) {
      const root = queue.shift();
      const elems = root.querySelectorAll ? root.querySelectorAll('*') : [];
      elems.forEach(el => {
        if (el.shadowRoot) {
          if (el.shadowRoot.adoptedStyleSheets) {
            sheets.push(...el.shadowRoot.adoptedStyleSheets);
          }
          if (el.shadowRoot.styleSheets) {
            sheets.push(...Array.from(el.shadowRoot.styleSheets));
          }
          queue.push(el.shadowRoot);
        }
      });
    }
    if (document.adoptedStyleSheets) sheets.push(...document.adoptedStyleSheets);
    return sheets;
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
    convertColor,
    rewriteColors,
    rgbToHsl,
    rgbToOklch,
    renderCssBlock,
    renderInlineCss,
    renderInOutputFormat,
    renderTailwind,
    pushHistory,
    getHistory,
    clearHistory,
    deepElementFromPoint,
    collectAllStyleSheets,
    getCleanHtml,
    getCleanInnerHtml,
    cloneForExport,
    indentHtml,
    collectAppliedRules,
    copyToClipboard
  };
})();
