# EGX Bot Protection Analysis - Exact Detection Methods

## Evidence from Network Requests

### 1. TSPD Protection System
```
https://www.egx.com.eg/TSPD/...?type=11
https://www.egx.com.eg/TSPD/...?type=12
https://www.egx.com.eg/TSPD/...?type=13
```

**TSPD** = Bot Protection/Fingerprinting System
- Type 11: Initial fingerprinting/beacon
- Type 12: Behavioral tracking
- Type 13: Click/interaction monitoring

### 2. Extension Detection
Multiple `chrome-extension://invalid/` requests indicate:
- Active extension detection
- Chrome API presence checking
- Content script injection detection

## Exact Detection Methods Used

### A. Event Property Detection

#### 1. `isTrusted` Property
```javascript
// Our current code creates:
new MouseEvent('click', {...})  // isTrusted: false ❌

// Real user clicks have:
event.isTrusted === true  // ✅
```

**Detection**: TSPD checks `event.isTrusted` - synthetic events are `false`

#### 2. Missing Event Sequence
Real user clicks generate this sequence:
```
1. mousemove (multiple, with path)
2. pointerover
3. pointerenter  
4. mouseover
5. mouseenter
6. mousedown
7. mouseup
8. click
```

**Our current code**: Only dispatches `mousedown`, `mouseup`, `click` - missing the pointer events!

### B. Mouse Movement Detection

#### 1. Perfect Coordinates
```javascript
// Our code:
const x = rect.left + rect.width / 2;  // Always center X
const y = rect.top + rect.height / 2;  // Always center Y
```

**Detection**: Real users never click exactly center - always slight variation

#### 2. No Movement Path
- Real users: Mouse moves in curved path from current position to link
- Our code: Jumps directly to link (no mousemove events)

**Detection**: TSPD tracks mouse movement between elements

#### 3. Movement Speed
- Real users: Variable speed (fast at start, slow near target)
- Our code: Instant (no movement)

### C. Timing Pattern Detection

#### 1. Event Timing
Real user timing:
```
mousedown → 50-200ms → mouseup → 10-50ms → click
```

Our timing:
```
mousedown → 10-30ms → mouseup → 10-30ms → click
```

**Too fast!** Real users hold mouse button longer

#### 2. Hover Time
- Real users: 100-500ms hover before click
- Our code: 1000ms (too consistent)

### D. Extension Detection

#### 1. Chrome API Presence
```javascript
window.chrome.runtime  // ✅ Detected
window.chrome.storage  // ✅ Detected
chrome.storage.local.get()  // ✅ Network request visible
```

#### 2. Content Script Injection
- Extension content scripts are detectable
- `window.egxExtractorLoaded` or similar markers
- Script execution patterns

#### 3. Extension Network Requests
- `chrome-extension://` protocol requests
- Background page communication
- Storage sync requests

### E. Browser Fingerprinting

#### 1. WebDriver Detection
```javascript
navigator.webdriver === true  // Automation flag
```

#### 2. Plugin Detection
- Extension plugins visible
- Missing normal browser plugins

#### 3. User Agent Anomalies
- Extension-modified headers
- Automation indicators

### F. Behavioral Analysis

#### 1. Click Pattern
- Perfect center clicks
- No variation
- Same pattern every time

#### 2. Link Finding Speed
- Finding links instantly (too fast)
- Real users take 200-1000ms to locate link

#### 3. No Failed Attempts
- Real users sometimes miss or click wrong element
- Our code: Always succeeds

## What TSPD Specifically Checks

Based on research and network patterns:

### 1. Event.isTrusted
```javascript
if (!event.isTrusted) {
  // Block - synthetic event
}
```

### 2. Mouse Movement Path
```javascript
// Tracks mouse position over time
// Checks for:
- Curved path (not straight line)
- Variable speed
- Natural deceleration near target
```

### 3. Event Sequence Completeness
```javascript
// Checks if all events are present:
- pointerover ✓
- pointerenter ✓
- mouseover ✓
- mouseenter ✓
- mousedown ✓
- mouseup ✓
- click ✓
```

### 4. Click Coordinates
```javascript
// Checks if click is:
- Exactly center (suspicious)
- Within clickable area
- Has natural variation
```

### 5. Timing Patterns
```javascript
// Analyzes:
- Time between events
- Click duration
- Hover time
- Movement speed
```

### 6. Extension Detection
```javascript
// Checks for:
- window.chrome.runtime
- chrome-extension:// requests
- Content script markers
- Extension APIs
```

## Why Our Current Approach Fails

1. ❌ **Synthetic Events**: `isTrusted: false`
2. ❌ **Missing Pointer Events**: No `pointerover`, `pointerenter`
3. ❌ **Perfect Coordinates**: Always center
4. ❌ **No Mouse Movement**: Jump directly to link
5. ❌ **Extension APIs**: `chrome.storage` calls are detectable
6. ❌ **Too Fast**: Event timing is unrealistic
7. ❌ **No Variation**: Same pattern every time

## Solutions

### Option 1: Real Mouse Movement (Hard)
- Move mouse from current position to link
- Generate curved path with variable speed
- Add pointer events
- Still has `isTrusted: false` issue

### Option 2: User Gesture Required (Best)
- Require actual user click
- Extension only collects links
- No automation = no detection

### Option 3: Bookmarklet (No Extension)
- No extension = no extension detection
- Still need to handle event properties

### Option 4: Browser Automation Tool
- Puppeteer with stealth plugins
- Can mask webdriver, but still detectable

## Recommended: Manual Mode

Since TSPD is sophisticated, the best approach is:

1. **User manually clicks** through pages
2. **Extension only collects** PDF links from visited pages
3. **No automation** = no detection
4. **Export links** when done

This avoids all detection because there's no automation to detect!
