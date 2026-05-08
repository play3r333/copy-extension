# Copy — CSS & HTML Inspector for Chrome

A Manifest V3 Chrome extension that lets you **hover any element on a page,
see its CSS, and copy it with one click**. Designed as a fully-loaded
alternative to CSS Scan 4.0, plus two superpowers it doesn't have:

- **Area-select** — drag a rectangle and copy the HTML+CSS of everything
  inside it.
- **Whole-page export** — grab the full markup and stylesheets as a
  single self-contained document, perfect for feeding to an AI ("re-create
  this page").

## What's new in v1.1

| Feature | What it does |
|---|---|
| **Pseudo-class toggles** | Buttons in the tooltip for `:hover`, `:focus`, `:active`, `:visited`. Counts show how many matching rules exist; click to expand the per-pseudo CSS and copy it independently. |
| **Inline value editing** | While **pinned**, click any value in the tooltip → it becomes editable. Press Enter to apply via `element.style.setProperty(...)` for live preview. Esc reverts. |
| **Color format toggle** | One-click switch between `RGB`, `HEX`, `HSL`, `OKLCH`. Applies to the tooltip *and* the next copy. Configurable in popup or directly in the tooltip header. |
| **Output format toggle** | Copy as `CSS`, `SCSS`, `styled-components`, `JS object`, or `Tailwind classes` (with arbitrary-value fallback). Lives in the popup and tooltip. |
| **Clipboard history** | Last 12 copies are remembered in `chrome.storage.local`. Inline panel via the `⎘` button in the tooltip, or full panel in the popup. Click any entry to re-copy it. |
| **Shadow DOM piercing** | Hover/walk inside Web Components — `deepElementFromPoint` traverses open shadow roots, and the rule walker collects styles from `adoptedStyleSheets` and `shadowRoot.styleSheets`. |

## Install (Load Unpacked)

1. Download / clone this repo (or unzip the release zip).
2. Open `chrome://extensions` (or `edge://extensions`).
3. Toggle **Developer mode** on (top-right).
4. Click **Load unpacked** and pick the `copy-extension` folder.
5. Pin the green check icon in the toolbar.

## Usage

| Trigger | What it does |
|---|---|
| Toolbar icon | Opens a popup with all four modes + format/history controls. |
| `Alt+Shift+C` | Toggle inspector. |
| `Alt+Shift+A` | Toggle area-select. |
| Right-click anywhere on a page | Context menu shortcuts for each mode. |

### Inspect mode

* **Hover** — element gets a green outline; a CSS Scan-style tooltip
  appears with breadcrumb (parent → current → first child), dimensions,
  font info, format toggles, pseudo-class toggles, and the cleaned-up
  CSS rule for the element.
* **Click** — copy the CSS in the currently selected output format.
* **Shift+Click** — copy HTML **and** the CSS for that subtree.
* **Alt+Click** — copy HTML only.
* **Space** — pin the tooltip so you can read it / edit values.
* **↑ / ↓** (while pinned) — walk to parent / first child without losing
  focus. Crosses shadow-root boundaries when present.
* **Click any value (while pinned)** — edit it inline; Enter applies.
* **`⎘` button in tooltip** — open clipboard history overlay.
* **Esc** — close the history panel, then unpin, then exit.

### Area-select mode

Drag a rectangle. On release, every element fully inside is collected
under their lowest common ancestor and copied as standalone HTML+CSS.

### Whole-page mode

Two flavours from the popup:

* **Copy Whole Page** — `<!DOCTYPE html>` + cleaned markup + every
  same-origin stylesheet, glued into one document.
* **Copy Page HTML only** — markup without stylesheets.

Cross-origin stylesheets the browser blocks from JS introspection are
skipped silently. To compensate, the area / element exporters also emit
per-element computed-style rules so the snippet still renders close to
the original.

## Output formats (v1.1)

```css
/* css */
.btn-primary {
  background: #4ade80;
  color: #0b0e14;
  padding: 10px 18px;
}
```

```scss
/* scss (same syntax, indented for nesting-friendliness) */
.btn-primary {
  background: #4ade80;
  color: #0b0e14;
  padding: 10px 18px;
}
```

```js
// styled
const BtnPrimary = styled.button`
  background: #4ade80;
  color: #0b0e14;
  padding: 10px 18px;
`;

// js object
{
  background: "#4ade80",
  color: "#0b0e14",
  padding: "10px 18px"
}
```

```html
<!-- tailwind (best-effort with arbitrary fallback) -->
<button class="bg-[#4ade80] text-[#0b0e14] py-[10px] px-[18px]">…</button>
```

## File layout

```
copy-extension/
├── manifest.json            # MV3 manifest
├── background.js            # Service worker — commands, context menu, message bus
├── content/
│   ├── inspector.js         # Hover overlay, tooltip, copy actions, pseudo + history
│   ├── inspector.css        # Overlay & tooltip styles (namespaced + !important)
│   ├── area-select.js       # Drag-rectangle picker
│   └── exporter.js          # Builds standalone HTML+CSS snippets
├── lib/
│   ├── style-cleaner.js     # Strips UA defaults, collapses shorthands, pseudo-class collection
│   └── css-utils.js         # Selectors, color formats, clipboard history, output formatters,
│                            #   shadow-DOM helpers (deepElementFromPoint, collectAllStyleSheets)
├── popup/
│   ├── popup.html / popup.css / popup.js
└── icons/icon{16,32,48,128}.png
```

## Why "Copy"?

Because that's the entire job description: see something pretty, take it
home. Built specifically so you can paste real-world HTML+CSS into an LLM
and ask it to "make me one like this".

## Privacy

The extension runs entirely in your browser. Nothing is sent to any
server, ever. The clipboard and `chrome.storage.local` are the only
things that leave the active tab — no telemetry, no remote calls.
