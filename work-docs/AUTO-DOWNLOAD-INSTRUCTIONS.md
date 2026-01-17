# Auto-Download from Open Tabs

## How It Works

1. **Open PDFs in tabs** (manually or via button) - This bypasses bot protection
2. **PDFs load in browser** - Real browser context with valid session
3. **Extension detects PDF tabs** - Finds all open EGX PDF tabs
4. **Auto-downloads** - Uses chrome.downloads API to save PDFs

## Method 1: Using Extension Popup

1. **Open PDFs in tabs first:**
   - Use `download-manual.html` → Click "Download All (Open in Tabs)"
   - Or manually open each PDF URL in a new tab
   - Wait 5-10 seconds for all PDFs to load

2. **Auto-download:**
   - Open extension popup
   - Click "🤖 Download from Open PDF Tabs"
   - Extension will find all open PDF tabs and download them

## Method 2: Using download-manual.html

1. **Open the HTML file** in your browser
2. **Click "Download All (Open in Tabs)"** - Opens all PDFs
3. **Wait 5-10 seconds** for PDFs to load
4. **Click "🤖 Auto-Download from Open Tabs"** - Downloads all

## Method 3: Automatic (Content Script)

The extension automatically detects when PDF tabs are opened and can trigger downloads:

1. Open PDF in new tab
2. Content script (`auto-download-tabs.js`) runs on PDF page
3. Sends message to background script
4. Background script downloads the PDF

## Why This Works

✅ **Tabs opened manually** = No bot detection (real user action)
✅ **PDFs load in browser** = Valid session, cookies, TSPD tokens
✅ **Download from loaded tabs** = PDF already accessible
✅ **chrome.downloads API** = Official Chrome method, different fingerprint

## Troubleshooting

### "No PDF tabs found"
- Make sure PDFs are actually open in tabs
- Check that URLs contain `egx.com.eg` and `.pdf`
- Wait a few seconds after opening tabs

### Downloads not starting
- Check background console (chrome://extensions → service worker)
- Look for error messages
- Make sure extension has "downloads" permission

### Downloads fail
- Check if PDFs actually loaded in tabs
- Some PDFs might be blocked even in tabs
- Try refreshing the PDF tab first

## Best Practice

1. Open all PDFs in tabs (manual action)
2. Wait for them to fully load (5-10 seconds)
3. Then trigger auto-download
4. This ensures PDFs are accessible before download


