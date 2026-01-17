# Troubleshooting Connection Error

## Issue: "Could not establish connection. Receiving end does not exist."

This means the popup can't communicate with the content script. Here's how to fix it:

### Step 1: Reload the Extension
1. Go to `chrome://extensions/`
2. Find "EGX News PDF Extractor"
3. Click the **reload** button (circular arrow icon)

### Step 2: Refresh the EGX Page
1. Go to the EGX search page
2. Press **F5** or **Ctrl+R** to refresh
3. Wait for page to fully load

### Step 3: Check Console for Errors
1. Open browser console (F12 → Console tab)
2. Look for any red error messages
3. Common errors:
   - Syntax errors in content.js
   - "Cannot redefine property" errors
   - "Uncaught TypeError" errors

### Step 4: Verify Content Script Loaded
In the console, you should see:
- `🔍 Starting detection monitoring...`
- `✅ Detection monitoring active!`
- `📡 Setting up message listener...`
- `✅ Message listener set up successfully`
- `Content script loaded, page state: ...`

If you DON'T see these messages, the content script didn't load.

### Step 5: Check Extension Permissions
1. Go to `chrome://extensions/`
2. Click "Details" on the extension
3. Make sure all permissions are granted
4. Check "Site access" - should be "On all sites" or "On click"

### Step 6: Try Manual Injection (if needed)
If the content script still doesn't load, try:
1. Open console on EGX page
2. Run: `chrome.runtime.sendMessage({action: 'test'})`
3. If you get an error, the content script isn't loaded

### Common Causes:
1. **Syntax Error**: Check console for JavaScript errors
2. **Manifest Error**: Check `chrome://extensions/` for manifest errors
3. **Page Not Matching**: Make sure URL matches `https://www.egx.com.eg/*`
4. **Extension Not Enabled**: Check if extension is enabled
5. **Content Script Failed**: Check console for errors during script load

### If Still Not Working:
1. Disable all other extensions
2. Try in incognito mode
3. Clear browser cache
4. Reinstall the extension



