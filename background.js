/* Copy — background service worker
 * Handles toolbar clicks, keyboard commands, context menu, and message
 * routing between the popup and the active tab's content script.
 */

const CONTEXT_MENU_IDS = {
  inspect: 'copy-ext-inspect',
  area: 'copy-ext-area',
  copyHtml: 'copy-ext-copy-html',
  copyHtmlCss: 'copy-ext-copy-html-css',
  copyPage: 'copy-ext-copy-page',
  copyPageHtml: 'copy-ext-copy-page-html'
};

chrome.runtime.onInstalled.addListener(() => {
  rebuildContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  rebuildContextMenu();
});

function rebuildContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_IDS.inspect,
      title: 'Inspect & copy CSS',
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: CONTEXT_MENU_IDS.area,
      title: 'Select area to copy HTML+CSS',
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: 'copy-ext-sep-1',
      type: 'separator',
      contexts: ['all']
    });
    chrome.contextMenus.create({
      id: CONTEXT_MENU_IDS.copyPage,
      title: 'Copy full page HTML+CSS',
      contexts: ['page']
    });
    chrome.contextMenus.create({
      id: CONTEXT_MENU_IDS.copyPageHtml,
      title: 'Copy full page HTML',
      contexts: ['page']
    });
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || !tab.id) return;
  await ensureContentScript(tab.id);
  switch (info.menuItemId) {
    case CONTEXT_MENU_IDS.inspect:
      send(tab.id, { type: 'copy-ext:activate', mode: 'inspect' });
      break;
    case CONTEXT_MENU_IDS.area:
      send(tab.id, { type: 'copy-ext:activate', mode: 'area' });
      break;
    case CONTEXT_MENU_IDS.copyPage:
      send(tab.id, { type: 'copy-ext:copy-page' });
      break;
    case CONTEXT_MENU_IDS.copyPageHtml:
      send(tab.id, { type: 'copy-ext:copy-page-html' });
      break;
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  await ensureContentScript(tab.id);
  if (command === 'toggle-inspector') {
    const state = await safeSend(tab.id, { type: 'copy-ext:get-state' });
    if (state && (state.mode === 'inspect' || state.mode === 'pinned')) {
      send(tab.id, { type: 'copy-ext:deactivate' });
    } else {
      send(tab.id, { type: 'copy-ext:activate', mode: 'inspect' });
    }
  } else if (command === 'toggle-area-select') {
    const state = await safeSend(tab.id, { type: 'copy-ext:get-state' });
    if (state && state.mode === 'area') {
      send(tab.id, { type: 'copy-ext:deactivate' });
    } else {
      send(tab.id, { type: 'copy-ext:activate', mode: 'area' });
    }
  }
});

// Forward popup → content-script messages and update the action badge
// based on broadcast state events from the inspector.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'copy-ext:state') {
    const tabId = sender.tab && sender.tab.id;
    if (tabId) {
      const isActive = msg.mode && msg.mode !== 'off';
      chrome.action.setBadgeText({ tabId, text: isActive ? 'ON' : '' });
      chrome.action.setBadgeBackgroundColor({ tabId, color: isActive ? '#16a34a' : '#0000' });
    }
    return false;
  }

  if (msg.type === 'copy-ext:popup-action') {
    handlePopupAction(msg.action, msg.payload).then(result => sendResponse(result || { ok: true }));
    return true;
  }

  return false;
});

async function handlePopupAction(action, payload) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return { ok: false, error: 'no-active-tab' };
  const url = tab.url || '';
  if (/^chrome:\/\//.test(url) || /^edge:\/\//.test(url) || /^about:/.test(url) ||
      /^chrome-extension:\/\//.test(url) || /^https?:\/\/chrome\.google\.com\/webstore/.test(url)) {
    return { ok: false, error: 'restricted-url' };
  }
  await ensureContentScript(tab.id);

  switch (action) {
    case 'inspect':
      await safeSend(tab.id, { type: 'copy-ext:activate', mode: 'inspect' });
      return { ok: true };
    case 'area':
      await safeSend(tab.id, { type: 'copy-ext:activate', mode: 'area' });
      return { ok: true };
    case 'stop':
      await safeSend(tab.id, { type: 'copy-ext:deactivate' });
      return { ok: true };
    case 'copy-page':
      await safeSend(tab.id, { type: 'copy-ext:copy-page' });
      return { ok: true };
    case 'copy-page-html':
      await safeSend(tab.id, { type: 'copy-ext:copy-page-html' });
      return { ok: true };
    case 'set-options':
      await safeSend(tab.id, { type: 'copy-ext:set-options', options: payload });
      return { ok: true };
    case 'set-format':
      await safeSend(tab.id, { type: 'copy-ext:set-format', payload });
      return { ok: true };
    case 'clipboard-write':
      await safeSend(tab.id, { type: 'copy-ext:clipboard-write', text: payload && payload.text });
      return { ok: true };
    case 'get-state':
      return await safeSend(tab.id, { type: 'copy-ext:get-state' }) || { mode: 'off' };
    default:
      return { ok: false, error: 'unknown-action' };
  }
}

// Make sure the content script is injected. Newly installed extensions
// only inject on subsequent navigations, so we top-up here on demand.
async function ensureContentScript(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'copy-ext:get-state' });
    if (res) return true;
  } catch (_) { /* not loaded yet */ }
  try {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ['content/inspector.css']
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [
        'lib/style-cleaner.js',
        'lib/css-utils.js',
        'content/area-select.js',
        'content/exporter.js',
        'content/inspector.js'
      ]
    });
    return true;
  } catch (e) {
    return false;
  }
}

async function safeSend(tabId, msg) {
  try { return await chrome.tabs.sendMessage(tabId, msg); }
  catch (_) { return null; }
}

function send(tabId, msg) {
  chrome.tabs.sendMessage(tabId, msg).catch(() => { /* ignore */ });
}
