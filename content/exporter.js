/* Copy — Exporters
 * Builds a self-contained HTML document for an element subtree. The
 * output bundles all stylesheet rules that match elements inside the
 * subtree so it can be pasted into another page (or fed to an AI) and
 * render close to the original.
 */
(function () {
  'use strict';

  function exportElementAsHtmlCss(rootEl, options) {
    options = options || {};
    const css = window.__CopyExtCss;
    const cleaner = window.__CopyExtStyleCleaner;
    if (!rootEl || !css) return { html: '', css: '', combined: '' };

    const html = css.getCleanHtml(rootEl);
    const matchedCss = css.collectAppliedRules(rootEl);

    // Inline computed-style fallback — useful when stylesheets are
    // cross-origin and we can't read their rules.
    const inlineRules = [];
    if (options.includeInline !== false) {
      const elements = [rootEl, ...rootEl.querySelectorAll('*')];
      elements.forEach((el, idx) => {
        if (el.id && el.id.startsWith('__copy_ext_')) return;
        const sel = css.uniqueSelectorFor(el, rootEl.parentElement || document.documentElement);
        if (!sel) return;
        const styles = cleaner.getAppliedStyles(el, { dropInherited: true });
        if (styles.length === 0) return;
        inlineRules.push(css.renderCssBlock(sel, styles));
      });
    }

    const combinedCss = [matchedCss, inlineRules.join('\n\n')]
      .filter(Boolean)
      .join('\n\n/* --- inline-resolved styles --- */\n\n');

    return {
      html,
      css: combinedCss,
      combined: buildStandalone(html, combinedCss, document.title || 'Copied snippet')
    };
  }

  function exportElementsAsHtmlCss(elements, root, options) {
    // For area selection: we still want a single self-contained block.
    return exportElementAsHtmlCss(root, options);
  }

  function exportFullPage(options) {
    options = options || {};
    const css = window.__CopyExtCss;
    if (!css) return { html: '', css: '', combined: '' };

    const cleanRoot = css.cloneForExport(document.documentElement);
    const html = '<!DOCTYPE html>\n' + css.indentHtml(cleanRoot.outerHTML);

    // Stylesheets — both same-origin (rule-walk) and cross-origin
    // (preserve <link>/<style> contents we can read).
    const rules = [];
    Array.from(document.styleSheets).forEach(sheet => {
      let cssRules;
      try { cssRules = sheet.cssRules; } catch (_) { return; }
      if (!cssRules) return;
      Array.from(cssRules).forEach(rule => {
        rules.push(rule.cssText);
      });
    });

    return {
      html,
      css: rules.join('\n'),
      combined: buildStandalone(html, rules.join('\n'), document.title || 'Copied page'),
      url: location.href
    };
  }

  function buildStandalone(html, cssText, title) {
    const safeTitle = (title || '').replace(/</g, '&lt;');
    // If the extracted html already starts with <html, use it as-is.
    if (/^\s*<!doctype/i.test(html) || /^\s*<html/i.test(html)) {
      // Inject our extra stylesheet just before </head>.
      if (/<\/head>/i.test(html)) {
        return html.replace(
          /<\/head>/i,
          `  <style id="copy-extension-extracted">\n${cssText}\n  </style>\n</head>`
        );
      }
    }
    return [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '  <meta charset="UTF-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
      `  <title>${safeTitle}</title>`,
      '  <style>',
      cssText,
      '  </style>',
      '</head>',
      '<body>',
      html,
      '</body>',
      '</html>'
    ].join('\n');
  }

  window.__CopyExtExporter = {
    exportElementAsHtmlCss,
    exportElementsAsHtmlCss,
    exportFullPage
  };
})();
