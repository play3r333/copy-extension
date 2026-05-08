/* Copy — Style Cleaner
 * Returns "applied" CSS for an element by diffing computed styles
 * against a default baseline element of the same tag, dropping shorthand
 * duplicates and properties that match user-agent defaults.
 */
(function () {
  'use strict';

  // Baseline cache so we don't re-compute defaults for every hover
  const baselineCache = new Map();

  // Properties we always want to keep even when they match defaults,
  // because they are visually significant when present.
  const ALWAYS_KEEP = new Set([
    'background-color',
    'background-image',
    'color',
    'cursor',
    'display',
    'opacity'
  ]);

  // Shorthands → list of longhands they expand to. If the shorthand is
  // present, we drop the longhands to keep output tidy.
  const SHORTHAND_MAP = {
    'background': [
      'background-color', 'background-image', 'background-repeat',
      'background-attachment', 'background-position', 'background-size',
      'background-origin', 'background-clip'
    ],
    'font': [
      'font-family', 'font-size', 'font-weight', 'font-style',
      'font-variant', 'line-height'
    ],
    'border': [
      'border-width', 'border-style', 'border-color',
      'border-top', 'border-right', 'border-bottom', 'border-left',
      'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
      'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
      'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'
    ],
    'margin': ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'],
    'padding': ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
    'inset': ['top', 'right', 'bottom', 'left'],
    'border-radius': [
      'border-top-left-radius', 'border-top-right-radius',
      'border-bottom-right-radius', 'border-bottom-left-radius'
    ],
    'flex': ['flex-grow', 'flex-shrink', 'flex-basis'],
    'grid': [
      'grid-template-rows', 'grid-template-columns', 'grid-template-areas',
      'grid-auto-rows', 'grid-auto-columns', 'grid-auto-flow'
    ],
    'place-items': ['align-items', 'justify-items'],
    'place-content': ['align-content', 'justify-content'],
    'place-self': ['align-self', 'justify-self'],
    'overflow': ['overflow-x', 'overflow-y'],
    'transition': [
      'transition-property', 'transition-duration',
      'transition-timing-function', 'transition-delay'
    ],
    'animation': [
      'animation-name', 'animation-duration', 'animation-timing-function',
      'animation-delay', 'animation-iteration-count', 'animation-direction',
      'animation-fill-mode', 'animation-play-state'
    ],
    'list-style': ['list-style-type', 'list-style-position', 'list-style-image'],
    'outline': ['outline-width', 'outline-style', 'outline-color']
  };

  // Properties that are noisy and rarely useful. We only keep them when the
  // user has explicitly opted in or the value is non-default.
  const NOISY_PROPS = new Set([
    '-webkit-tap-highlight-color',
    '-webkit-text-size-adjust',
    '-webkit-text-fill-color',
    '-webkit-locale',
    '-webkit-print-color-adjust',
    '-webkit-rtl-ordering',
    'app-region',
    'caret-color',
    'block-size',
    'inline-size',
    'inset-block-start',
    'inset-block-end',
    'inset-inline-start',
    'inset-inline-end',
    'border-block-start-color', 'border-block-end-color',
    'border-block-start-style', 'border-block-end-style',
    'border-block-start-width', 'border-block-end-width',
    'border-inline-start-color', 'border-inline-end-color',
    'border-inline-start-style', 'border-inline-end-style',
    'border-inline-start-width', 'border-inline-end-width',
    'margin-block-start', 'margin-block-end',
    'margin-inline-start', 'margin-inline-end',
    'padding-block-start', 'padding-block-end',
    'padding-inline-start', 'padding-inline-end',
    'overscroll-behavior-block', 'overscroll-behavior-inline',
    'scroll-margin-block-start', 'scroll-margin-block-end',
    'scroll-margin-inline-start', 'scroll-margin-inline-end',
    'scroll-padding-block-start', 'scroll-padding-block-end',
    'scroll-padding-inline-start', 'scroll-padding-inline-end',
    'text-emphasis-color',
    'text-decoration-color',
    'text-decoration-style',
    'text-decoration-line',
    'text-decoration-thickness',
    'text-underline-position',
    '-webkit-border-image',
    'border-image-source', 'border-image-slice', 'border-image-width',
    'border-image-outset', 'border-image-repeat',
    'mask-type',
    'mask-composite',
    'mask-mode',
    'shape-image-threshold',
    'shape-margin',
    'shape-outside'
  ]);

  // For shorthand priority: if a shorthand resolves to the same final
  // value as the longhands combined we prefer the shorthand.
  const ORDERED_PROPS = [
    'content',
    'display',
    'position',
    'top', 'right', 'bottom', 'left',
    'inset',
    'z-index',
    'flex', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis',
    'order',
    'grid', 'grid-template', 'grid-template-rows', 'grid-template-columns',
    'grid-template-areas', 'grid-auto-rows', 'grid-auto-columns', 'grid-auto-flow',
    'grid-row', 'grid-row-start', 'grid-row-end',
    'grid-column', 'grid-column-start', 'grid-column-end',
    'gap', 'row-gap', 'column-gap',
    'align-items', 'align-self', 'align-content',
    'justify-items', 'justify-self', 'justify-content',
    'place-items', 'place-self', 'place-content',
    'float', 'clear',
    'box-sizing',
    'width', 'height',
    'min-width', 'min-height',
    'max-width', 'max-height',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border', 'border-width', 'border-style', 'border-color',
    'border-top', 'border-right', 'border-bottom', 'border-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'border-radius',
    'border-top-left-radius', 'border-top-right-radius',
    'border-bottom-right-radius', 'border-bottom-left-radius',
    'outline', 'outline-width', 'outline-style', 'outline-color', 'outline-offset',
    'box-shadow',
    'background',
    'background-color', 'background-image', 'background-attachment',
    'background-clip', 'background-origin',
    'background-position', 'background-repeat', 'background-size',
    'color',
    'opacity',
    'visibility',
    'overflow', 'overflow-x', 'overflow-y',
    'cursor',
    'pointer-events',
    'user-select',
    'font',
    'font-family', 'font-size', 'font-weight', 'font-style',
    'font-variant', 'font-stretch',
    'line-height', 'letter-spacing', 'word-spacing',
    'text-align', 'text-decoration', 'text-transform', 'text-indent',
    'text-overflow', 'text-shadow', 'white-space', 'word-break', 'word-wrap',
    'list-style', 'list-style-type', 'list-style-position', 'list-style-image',
    'transform', 'transform-origin',
    'transition',
    'transition-property', 'transition-duration',
    'transition-timing-function', 'transition-delay',
    'animation',
    'animation-name', 'animation-duration', 'animation-timing-function',
    'animation-delay', 'animation-iteration-count', 'animation-direction',
    'animation-fill-mode', 'animation-play-state',
    'filter', 'backdrop-filter',
    'mix-blend-mode',
    'object-fit', 'object-position',
    'will-change',
    'isolation',
    'contain'
  ];

  function getBaselineFor(tagName) {
    const key = tagName.toLowerCase();
    if (baselineCache.has(key)) return baselineCache.get(key);

    // Build an isolated iframe to capture true UA defaults without
    // leaking anything from the page's own stylesheets.
    let iframe = document.getElementById('__copy_ext_baseline_iframe__');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = '__copy_ext_baseline_iframe__';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed!important;left:-99999px!important;top:0!important;' +
        'width:1px!important;height:1px!important;border:0!important;opacity:0!important;' +
        'pointer-events:none!important;visibility:hidden!important;';
      document.documentElement.appendChild(iframe);
      try {
        iframe.contentDocument.open();
        iframe.contentDocument.write('<!DOCTYPE html><html><head></head><body></body></html>');
        iframe.contentDocument.close();
      } catch (_) {
        // some sandboxed pages may block this; we'll fall back to a coarse baseline
      }
    }

    const doc = iframe.contentDocument;
    if (!doc) {
      const fallback = {};
      baselineCache.set(key, fallback);
      return fallback;
    }
    const probe = doc.createElement(key);
    doc.body.appendChild(probe);
    const computed = doc.defaultView.getComputedStyle(probe);
    const baseline = {};
    for (let i = 0; i < computed.length; i++) {
      const prop = computed.item(i);
      baseline[prop] = computed.getPropertyValue(prop);
    }
    probe.remove();
    baselineCache.set(key, baseline);
    return baseline;
  }

  function buildShorthand(name, longhands, computed) {
    // Resolve shorthand from longhand values. We keep this conservative —
    // only collapse when all longhands are present and consistent.
    if (name === 'margin' || name === 'padding' || name === 'inset') {
      const parts = longhands.map(l => computed.getPropertyValue(l));
      if (parts.some(p => !p)) return null;
      const [t, r, b, l] = parts;
      if (t === r && r === b && b === l) return t;
      if (t === b && r === l) return `${t} ${r}`;
      if (r === l) return `${t} ${r} ${b}`;
      return `${t} ${r} ${b} ${l}`;
    }
    if (name === 'border-radius') {
      const tl = computed.getPropertyValue('border-top-left-radius');
      const tr = computed.getPropertyValue('border-top-right-radius');
      const br = computed.getPropertyValue('border-bottom-right-radius');
      const bl = computed.getPropertyValue('border-bottom-left-radius');
      if (tl === tr && tr === br && br === bl) return tl;
      if (tl === br && tr === bl) return `${tl} ${tr}`;
      if (tr === bl) return `${tl} ${tr} ${br}`;
      return `${tl} ${tr} ${br} ${bl}`;
    }
    if (name === 'border') {
      const w = computed.getPropertyValue('border-top-width');
      const s = computed.getPropertyValue('border-top-style');
      const c = computed.getPropertyValue('border-top-color');
      const sides = ['top', 'right', 'bottom', 'left'];
      const same = sides.every(sd =>
        computed.getPropertyValue(`border-${sd}-width`) === w &&
        computed.getPropertyValue(`border-${sd}-style`) === s &&
        computed.getPropertyValue(`border-${sd}-color`) === c
      );
      if (!same) return null;
      if (s === 'none' || s === '') return null;
      return `${w} ${s} ${c}`.trim();
    }
    return null;
  }

  function getAppliedStyles(el, options) {
    options = options || {};
    if (!el || el.nodeType !== 1) return [];
    const computed = window.getComputedStyle(el);
    const baseline = getBaselineFor(el.tagName);
    const out = {};

    // Step 1: collect every property whose value differs from the UA baseline
    for (let i = 0; i < computed.length; i++) {
      const prop = computed.item(i);
      if (NOISY_PROPS.has(prop)) continue;
      // Custom properties only when explicitly enabled
      if (prop.startsWith('--') && !options.includeCustomProperties) continue;

      const value = computed.getPropertyValue(prop);
      if (!value) continue;

      const def = baseline[prop];
      const isMeaningful = ALWAYS_KEEP.has(prop) || def === undefined || def !== value;
      if (!isMeaningful) continue;

      // Skip empty / 'none' / 'normal' for border-style etc unless user keeps defaults
      if (value === 'none' && (prop === 'border' || prop.startsWith('border-') ||
        prop === 'outline' || prop === 'background-image' || prop === 'list-style-image')) {
        // keep border-style: none only if width > 0
      }

      out[prop] = value;
    }

    // Step 2: try to collapse longhands into shorthands
    Object.keys(SHORTHAND_MAP).forEach(short => {
      const longs = SHORTHAND_MAP[short];
      const presentLongs = longs.filter(l => out[l] !== undefined);
      if (presentLongs.length === 0) return;
      const shortValue = buildShorthand(short, longs, computed);
      if (shortValue && shortValue.trim() !== '') {
        // Only collapse if all relevant longhands are present
        if (short === 'margin' || short === 'padding' || short === 'inset' || short === 'border-radius') {
          if (presentLongs.length === longs.length) {
            longs.forEach(l => delete out[l]);
            out[short] = shortValue;
          }
        } else if (short === 'border') {
          // Only collapse when every side longhand is present consistently
          const widths = ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'];
          if (widths.every(w => out[w] !== undefined)) {
            longs.forEach(l => delete out[l]);
            out[short] = shortValue;
          }
        }
      }
    });

    // Step 3: drop styles that are clearly inherited and identical to parent
    if (options.dropInherited && el.parentElement) {
      const parentComputed = window.getComputedStyle(el.parentElement);
      ['color', 'font-family', 'font-size', 'font-weight', 'line-height',
        'text-align', 'letter-spacing', 'word-spacing', 'visibility', 'cursor']
        .forEach(p => {
          if (out[p] !== undefined && parentComputed.getPropertyValue(p) === out[p]) {
            delete out[p];
          }
        });
    }

    // Step 4: order properties for readable output
    const ordered = [];
    const remaining = new Set(Object.keys(out));
    ORDERED_PROPS.forEach(p => {
      if (remaining.has(p)) {
        ordered.push([p, out[p]]);
        remaining.delete(p);
      }
    });
    // Append anything else alphabetically
    Array.from(remaining).sort().forEach(p => ordered.push([p, out[p]]));

    return ordered;
  }

  function clearCache() {
    baselineCache.clear();
    const iframe = document.getElementById('__copy_ext_baseline_iframe__');
    if (iframe) iframe.remove();
  }

  // ────────────────────────────────────────────────────────────────────
  // Pseudo-class state collection
  //
  // For a given element, walk every stylesheet (including those reachable
  // through shadow roots) and find rules whose selector targets the
  // element when one of `pseudoClasses` is added (e.g. `.btn` is a hit
  // for `:hover` if `.btn:hover { ... }` exists).
  // ────────────────────────────────────────────────────────────────────

  const PSEUDO_CLASSES = ['hover', 'focus', 'focus-visible', 'focus-within', 'active', 'visited', 'checked', 'disabled', 'placeholder-shown'];

  function collectPseudoMatches(el, pseudoList) {
    const css = window.__CopyExtCss;
    const sheets = (css && css.collectAllStyleSheets)
      ? css.collectAllStyleSheets()
      : Array.from(document.styleSheets);
    const result = {};
    pseudoList.forEach(p => { result[p] = []; });

    const walk = (rule) => {
      if (rule.type === CSSRule.STYLE_RULE) {
        const selector = rule.selectorText || '';
        const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
        parts.forEach(part => {
          pseudoList.forEach(p => {
            const re = new RegExp(`:${p.replace(/-/g, '\\-')}(?![\\w-])`, 'g');
            if (!re.test(part)) return;
            const stripped = part.replace(re, '').trim();
            if (!stripped) return;
            try {
              if (el.matches && el.matches(stripped)) {
                const decls = parseDeclarations(rule.style.cssText);
                decls.forEach(([prop, value]) => {
                  if (NOISY_PROPS.has(prop)) return;
                  if (!result[p].some(([pp]) => pp === prop)) {
                    result[p].push([prop, value]);
                  }
                });
              }
            } catch (_) { /* invalid selector */ }
          });
        });
      } else if (rule.type === CSSRule.MEDIA_RULE || rule.type === CSSRule.SUPPORTS_RULE) {
        try { Array.from(rule.cssRules).forEach(walk); } catch (_) { /* ignore */ }
      }
    };

    sheets.forEach(sheet => {
      let rules;
      try { rules = sheet.cssRules; } catch (_) { return; }
      if (!rules) return;
      Array.from(rules).forEach(walk);
    });

    pseudoList.forEach(p => {
      if (!result[p].length) delete result[p];
      else {
        const ordered = [];
        const remaining = new Set(result[p].map(([k]) => k));
        const map = Object.fromEntries(result[p]);
        ORDERED_PROPS.forEach(prop => {
          if (remaining.has(prop)) {
            ordered.push([prop, map[prop]]);
            remaining.delete(prop);
          }
        });
        Array.from(remaining).sort().forEach(prop => ordered.push([prop, map[prop]]));
        result[p] = ordered;
      }
    });
    return result;
  }

  function parseDeclarations(cssText) {
    const out = [];
    if (!cssText) return out;
    // Split on `;` while respecting parens (rgb(...), url(...), gradient stops).
    let depth = 0; let cur = '';
    for (let i = 0; i < cssText.length; i++) {
      const ch = cssText[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      if (ch === ';' && depth === 0) {
        if (cur.trim()) pushDecl(cur, out);
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) pushDecl(cur, out);
    return out;
  }

  function pushDecl(seg, out) {
    const idx = seg.indexOf(':');
    if (idx === -1) return;
    const prop = seg.slice(0, idx).trim().toLowerCase();
    let value = seg.slice(idx + 1).trim();
    if (!prop || !value) return;
    value = value.replace(/!\s*important$/i, '').trim();
    out.push([prop, value]);
  }

  window.__CopyExtStyleCleaner = {
    getAppliedStyles,
    collectPseudoMatches,
    clearCache,
    PSEUDO_CLASSES
  };
})();
