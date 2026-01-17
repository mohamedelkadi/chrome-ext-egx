# Quick Test Instructions

Since browser automation can't handle file dialogs, please follow these steps:

## 1. Load Extension Manually
1. Open Chrome: `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select: `/Users/mo/work/stockastic/chrome_ext_egx`

## 2. Open Options Page
After loading, either:
- Click "Options" link next to the extension
- Or right-click extension icon → Options
- Or navigate to: `chrome-extension://[EXTENSION_ID]/options.html`

## 3. Configure
1. Paste service account JSON key
2. Enter folder ID: `0AG_fnFFmchhYUk9PVA` (or the full URL)
3. Click "Test Folder Access"
4. Check browser console (F12) for detailed logs

## 4. Check Console Logs
Open DevTools (F12) → Console tab
Look for logs starting with:
- `[ServiceAccount]` - Token generation
- `[Background]` - API calls and responses

The logs will show exactly what's happening!
