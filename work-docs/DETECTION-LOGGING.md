# Detection Logging Guide

## What We're Monitoring

The extension now logs all detection attempts. When you run it, check the browser console (F12) for these indicators:

### 1. Extension Detection
- `⚠️ window.chrome accessed!` - Site is checking for Chrome extension
- `⚠️ chrome.runtime accessed!` - Site is checking for extension runtime
- `⚠️ chrome.storage accessed!` - Site is checking for extension storage

### 2. Event Property Checks
- `⚠️ isTrusted property accessed!` - Site is checking if event is synthetic
- `📊 Created click event: { isTrusted: false }` - Our events are synthetic (detectable!)

### 3. Mouse Event Monitoring
- `🖱️ MouseEvent dispatched on link:` - Shows event details when dispatched
- `👆 click() method called on link:` - Shows when native click is called
- `📊 Click coordinates:` - Shows click position (always center = detectable)

### 4. Link Finding
- `🔍 querySelector called for news links:` - Site might be monitoring link queries
- `🔍 querySelectorAll called for links` - Site tracking link enumeration

### 5. Browser Fingerprinting
- `⚠️ navigator.webdriver accessed!` - Site checking for automation

### 6. Location Monitoring
- `🌐 window.location.href being set to:` - Site tracking navigation
- `🌐 window.location.href accessed:` - Site reading current location

## What to Look For

When you run the extension and it gets blocked, check the console logs in this order:

1. **Before clicking:**
   - Are extension APIs being accessed? (chrome.runtime, chrome.storage)
   - Is navigator.webdriver being checked?
   - Are event listeners being added to links?

2. **During click:**
   - What is the `isTrusted` value? (false = detectable)
   - Are click coordinates always center? (detectable)
   - What events are being dispatched?

3. **After click (if blocked):**
   - What was the last thing accessed before block?
   - Are there any error messages?

## Expected Detection Points

Based on our analysis, TSPD likely checks:

1. ✅ **isTrusted: false** - Synthetic events
2. ✅ **Perfect coordinates** - Always center
3. ✅ **Extension APIs** - chrome.runtime, chrome.storage
4. ✅ **Missing pointer events** - No pointerover/pointerenter
5. ✅ **Event timing** - Too fast/consistent

## Next Steps

After running and seeing the logs:

1. **Identify which check triggers the block**
   - Look for the last log before connection reset
   - That's likely the detection method

2. **Bypass that specific check**
   - If it's `isTrusted`, we need real user gestures
   - If it's coordinates, add variation
   - If it's extension APIs, minimize usage
   - If it's pointer events, add them

3. **Test incrementally**
   - Fix one issue at a time
   - Test after each fix
   - See which one actually works

## How to Use

1. Open browser console (F12)
2. Navigate to EGX search page
3. Start extraction
4. Watch console logs
5. Note which warnings appear
6. When blocked, check the last log entry
7. Share the logs so we can identify the exact detection method



