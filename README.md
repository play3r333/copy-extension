# Copy — CSS & HTML Inspector for Chrome

A Manifest V3 Chrome extension that lets you **hover any element on a page,
see its CSS, and copy it with one click**. Inspired by CSS Scan 4.0, with
two extra superpowers:

- **Area-select** — drag a rectangle and copy the HTML+CSS of everything
  inside it.
- **Whole-page export** — grab the full markup and stylesheets as a
  single self-contained document, perfect for feeding to an AI ("re-create
  this page").

## Install (Load Unpacked)

1. Download / clone this repo.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Toggle **Developer mode** on (top-right).
4. Click **Load unpacked** and pick the `copy-extension` folder.
5. Pin the green check icon in the toolbar.

The pre-packaged zip is also published at `releases/copy-extension.zip` if
you'd rather drag-and-drop straight into Chrome.

## Usage

| Trigger | What it does |
|---|---|
| Toolbar icon | Opens a popup with all four modes. |
| `Alt+Shift+C` | Toggle inspector. |
| `Alt+Shift+A` | Toggle area-select. |
| Right-click anywhere on a page | Context menu shortcuts for each mode. |

### Inspect mode

* **Hover** — element gets a green outline; a CSS Scan-style tooltip
  appears with breadcrumb (parent → current → first child), dimensions,
  font info, and the cleaned-up CSS rule for the element.
* **Click** — copy the CSS to clipboard.
* **Shift+Click** — copy HTML **and** the CSS for that subtree.
* **Alt+Click** — copy HTML only.
* **Space** — pin the tooltip so you can read it while moving the mouse.
* **↑ / ↓** (while pinned) — walk to parent / first child without losing
  focus.
* **Esc** — exit inspect mode.

### Area-select mode

Drag a rectangle. On release, every element fully inside is collected
under their lowest common ancestor and copied as standalone HTML+CSS.

### Whole-page mode

Two flavours from the popup:

* **Copy Whole Page** — `<!DOCTYPE html>` + cleaned markup + every
  same-origin stylesheet, glued into one document.
* **Copy Page HTML only** — markup without stylesheets.

Cross-origin stylesheets that the browser blocks from JS introspection
are skipped silently. To compensate, the area / element exporters also
emit per-element computed-style rules so the snippet still renders close
to the original.

## File layout

```
copy-extension/
├── manifest.json            # MV3 manifest
├── background.js            # Service worker — commands, context menu, message bus
├── content/
│   ├── inspector.js         # Hover overlay, tooltip, copy actions
│   ├── inspector.css        # Overlay & tooltip styles (namespaced + !important)
│   ├── area-select.js       # Drag-rectangle picker
│   └── exporter.js          # Builds standalone HTML+CSS snippets
├── lib/
│   ├── style-cleaner.js     # Strips UA defaults, collapses shorthands, orders props
│   └── css-utils.js         # Selectors, color parsing, clipboard, rule walking
├── popup/
│   ├── popup.html / popup.css / popup.js
└── icons/icon{16,32,48,128}.png
```

## Why "Copy"?

Because that's the entire job description: see something pretty, take
it home. Built specifically so you can paste real-world HTML+CSS into
an LLM and ask it to "make me one like this".

## Privacy

The extension runs entirely in your browser. Nothing is sent to any
server, ever. The clipboard is the only thing that leaves the page.
