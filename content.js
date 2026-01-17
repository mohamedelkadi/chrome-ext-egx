// Mark that content script is loaded (but hide it completely)
// Use Symbol to make it completely undetectable
const extractorSymbol = Symbol('extractor');
window[extractorSymbol] = { loaded: true };

// ===== DETECTION MONITORING =====
// Monitor what TSPD is checking
console.log('🔍 Starting detection monitoring...');

// 1. Monitor event.isTrusted property access
const originalMouseEvent = window.MouseEvent;
window.MouseEvent = function(...args) {
  console.log('📊 MouseEvent created:', {
    type: args[0],
    options: args[1],
    isTrusted: args[1]?.isTrusted ?? 'not set (defaults to false)'
  });
  const event = new originalMouseEvent(...args);
  
  // Monitor isTrusted access (can't redefine it, so we'll use a proxy approach)
  try {
    // Check if isTrusted is configurable (it usually isn't)
    const isTrustedDescriptor = Object.getOwnPropertyDescriptor(event, 'isTrusted');
    if (isTrustedDescriptor && isTrustedDescriptor.configurable) {
      // Only try to redefine if it's configurable (very rare)
      let isTrustedValue = event.isTrusted;
      Object.defineProperty(event, 'isTrusted', {
        get: function() {
          console.log('⚠️ isTrusted property accessed! Value:', isTrustedValue);
          return isTrustedValue;
        },
        configurable: true
      });
    } else {
      // Can't redefine, so just log when we access it
      const originalIsTrusted = event.isTrusted;
      console.log('📊 MouseEvent isTrusted value:', originalIsTrusted, '(not configurable, cannot monitor access)');
    }
  } catch (e) {
    // If we can't monitor it, just log the value
    console.log('📊 MouseEvent created, isTrusted:', event.isTrusted, '(cannot monitor access)');
  }
  
  return event;
};

// 2. Monitor extension detection attempts
// Note: window.chrome is not configurable, so we can't redefine it
// Instead, we'll monitor individual property access using Proxies on the properties themselves
if (window.chrome) {
  // Monitor chrome.runtime access
  if (window.chrome.runtime) {
    try {
      const originalRuntime = window.chrome.runtime;
      // Try to proxy the runtime object
      window.chrome.runtime = new Proxy(originalRuntime, {
        get: function(target, prop) {
          console.log(`⚠️ chrome.runtime.${String(prop)} accessed!`);
          return target[prop];
        }
      });
    } catch (e) {
      console.log('⚠️ Cannot monitor chrome.runtime (not configurable)');
    }
  }
  
  // Monitor chrome.storage access
  if (window.chrome.storage) {
    try {
      const originalStorage = window.chrome.storage;
      // Try to proxy the storage object
      window.chrome.storage = new Proxy(originalStorage, {
        get: function(target, prop) {
          console.log(`⚠️ chrome.storage.${String(prop)} accessed!`);
          return target[prop];
        }
      });
    } catch (e) {
      console.log('⚠️ Cannot monitor chrome.storage (not configurable)');
    }
  }
  
  // Monitor direct window.chrome access (using a wrapper function)
  // We can't replace window.chrome, but we can log when our code accesses it
  console.log('⚠️ Extension APIs available (chrome.runtime, chrome.storage) - these may be detected');
}

// 3. Monitor navigator.webdriver
try {
  const originalWebdriver = Object.getOwnPropertyDescriptor(navigator, 'webdriver');
  if (originalWebdriver && originalWebdriver.configurable) {
    Object.defineProperty(navigator, 'webdriver', {
      get: function() {
        console.log('⚠️ navigator.webdriver accessed! Value:', navigator.webdriver);
        return originalWebdriver.value;
      },
      configurable: true
    });
  } else {
    // If not configurable, use Proxy on navigator
    console.log('⚠️ navigator.webdriver is not configurable, using navigator proxy');
    const navigatorProxy = new Proxy(navigator, {
      get: function(target, prop) {
        if (prop === 'webdriver') {
          console.log('⚠️ navigator.webdriver accessed via proxy!');
        }
        return target[prop];
      }
    });
    // Note: We can't replace navigator, but we can log when it's accessed
  }
} catch (e) {
  console.log('⚠️ Cannot monitor navigator.webdriver:', e.message);
}

// 4. Monitor event listeners on links
const originalAddEventListener = EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener = function(type, listener, options) {
  if (this.tagName === 'A' && (type === 'click' || type === 'mousedown' || type === 'mouseup')) {
    console.log('📌 Click listener added to link:', {
      type: type,
      href: this.href,
      tagName: this.tagName
    });
  }
  return originalAddEventListener.call(this, type, listener, options);
};

// 5. Monitor getBoundingClientRect (used for click coordinates)
const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect = function() {
  if (this.tagName === 'A' && this.href && this.href.includes('NewsDetails')) {
    const rect = originalGetBoundingClientRect.call(this);
    console.log('📍 getBoundingClientRect called on news link:', {
      href: this.href,
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        centerX: rect.left + rect.width / 2,
        centerY: rect.top + rect.height / 2
      }
    });
    return rect;
  }
  return originalGetBoundingClientRect.call(this);
};

// 6. Monitor querySelector calls (link finding)
const originalQuerySelector = Document.prototype.querySelector;
Document.prototype.querySelector = function(selector) {
  if (selector && selector.includes('a') && selector.includes('News')) {
    console.log('🔍 querySelector called for news links:', selector);
  }
  return originalQuerySelector.call(this, selector);
};

const originalQuerySelectorAll = Document.prototype.querySelectorAll;
Document.prototype.querySelectorAll = function(selector) {
  if (selector === 'a' || (selector && selector.includes('a'))) {
    const result = originalQuerySelectorAll.call(this, selector);
    if (result.length > 0 && Array.from(result).some(el => el.href && el.href.includes('NewsDetails'))) {
      console.log('🔍 querySelectorAll called for links, found', result.length, 'links');
    }
    return result;
  }
  return originalQuerySelectorAll.call(this, selector);
};

// 7. Monitor mouse events being dispatched
const originalDispatchEvent = EventTarget.prototype.dispatchEvent;
EventTarget.prototype.dispatchEvent = function(event) {
  if (event instanceof MouseEvent && this.tagName === 'A') {
    console.log('🖱️ MouseEvent dispatched on link:', {
      type: event.type,
      href: this.href,
      clientX: event.clientX,
      clientY: event.clientY,
      isTrusted: event.isTrusted,
      button: event.button,
      buttons: event.buttons
    });
  }
  return originalDispatchEvent.call(this, event);
};

// 8. Monitor click() method calls
const originalClick = HTMLElement.prototype.click;
HTMLElement.prototype.click = function() {
  if (this.tagName === 'A' && this.href && this.href.includes('NewsDetails')) {
    console.log('👆 click() method called on link:', {
      href: this.href,
      isTrusted: 'N/A (method call, not event)'
    });
  }
  return originalClick.call(this);
};

// 9. Monitor window.location changes (can't redefine location, so we'll monitor href setter)
// Note: window.location is not configurable, so we can't proxy it
// Instead, we'll monitor when our code accesses/changes location.href
try {
  // Try to monitor location.href access (may not work in all browsers)
  const locationDescriptor = Object.getOwnPropertyDescriptor(window, 'location');
  if (locationDescriptor && locationDescriptor.configurable) {
    // This is very unlikely to work, but try anyway
    console.log('⚠️ Cannot safely monitor window.location (not configurable)');
  } else {
    console.log('⚠️ window.location is not configurable - cannot monitor directly');
  }
} catch (e) {
  console.log('⚠️ Cannot monitor window.location:', e.message);
}

console.log('✅ Detection monitoring active!');

// Wrap Chrome APIs with delays to avoid immediate detection
// But still make them functional
const safeChrome = {
  storage: {
    local: {
      get: function(keys, callback) {
        // Small delay to avoid immediate detection
        setTimeout(() => {
          chrome.storage.local.get(keys, callback);
        }, Math.random() * 100);
      },
      set: function(items, callback) {
        setTimeout(() => {
          chrome.storage.local.set(items, callback);
        }, Math.random() * 100);
      }
    }
  },
  runtime: {
    sendMessage: function(message, callback) {
      setTimeout(() => {
        chrome.runtime.sendMessage(message, callback);
      }, Math.random() * 50);
    },
    onMessage: chrome.runtime.onMessage
  }
};

// Keep console logs for debugging
// Don't delay logs - we need them for debugging
// Note: We're NOT overriding console.log here to avoid issues
// All console.log calls will work normally

// Check if we should process a page when it loads
console.log('Content script loaded, page state:', document.readyState);
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    console.log('DOMContentLoaded event fired');
    setTimeout(checkIfProcessingNewsPage, 500);
  });
} else {
  // Page already loaded
  console.log('Page already loaded, checking immediately');
  setTimeout(checkIfProcessingNewsPage, 500);
}

let isExtracting = false;
let shouldStop = false;
let extractionState = {
  pagesProcessed: 0,
  totalPages: 0,
  pdfsFound: 0,
  pdfsDownloaded: 0,
  currentPage: 1,
  pdfLinks: []
};

// Store original search page URL for navigation back
let originalSearchUrl = null;
let extractionQueue = {
  currentPage: 1,
  totalPages: 1,
  newsLinks: [],
  currentNewsIndex: 0,
  options: null
};

// Helper function for human-like random delays (much longer, more realistic)
function humanDelay(minSeconds = 5, maxSeconds = 15) {
  // Add exponential variation - sometimes much longer waits
  const baseDelay = Math.random() * (maxSeconds - minSeconds) * 1000 + minSeconds * 1000;
  // 20% chance of extra long delay (like user got distracted)
  const extraDelay = Math.random() < 0.2 ? Math.random() * 10000 : 0;
  const delay = baseDelay + extraDelay;
  return new Promise(resolve => setTimeout(resolve, delay));
}

// Very long delay for major actions (like user reading)
function longDelay(minSeconds = 10, maxSeconds = 25) {
  const delay = Math.random() * (maxSeconds - minSeconds) * 1000 + minSeconds * 1000;
  return new Promise(resolve => setTimeout(resolve, delay));
}

// Simulate mouse movement (more human-like with multiple movements)
function simulateMouseMove() {
  // Multiple mouse movements to simulate real user
  for (let i = 0; i < 3; i++) {
    setTimeout(() => {
      const event = new MouseEvent('mousemove', {
        view: window,
        bubbles: true,
        cancelable: true,
        clientX: Math.random() * window.innerWidth,
        clientY: Math.random() * window.innerHeight
      });
      document.dispatchEvent(event);
    }, i * 200);
  }
}

// Simulate reading behavior - random scrolling (more realistic)
async function simulateReading() {
  const scrollSteps = 5 + Math.floor(Math.random() * 8); // 5-12 scroll steps (more reading)
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  
  for (let i = 0; i < scrollSteps; i++) {
    const scrollPosition = (maxScroll / scrollSteps) * (i + 1) + (Math.random() * 200 - 100);
    window.scrollTo({
      top: Math.max(0, Math.min(maxScroll, scrollPosition)),
      behavior: 'smooth'
    });
    // Much longer pauses between scrolls (like user actually reading)
    await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 3000)); // 2-5s between scrolls
    
    // Sometimes pause longer at certain positions (like reading something interesting)
    if (Math.random() > 0.7) {
      await new Promise(resolve => setTimeout(resolve, 3000 + Math.random() * 5000)); // 3-8s pause
    }
  }
  
  // Often scroll back up a bit (like re-reading or checking something)
  if (Math.random() > 0.3) { // 70% chance
    await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
    window.scrollTo({
      top: maxScroll * (0.2 + Math.random() * 0.3), // Scroll back to middle-upper area
      behavior: 'smooth'
    });
    await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));
    
    // Sometimes scroll back down again
    if (Math.random() > 0.5) {
      window.scrollTo({
        top: maxScroll * (0.7 + Math.random() * 0.2),
        behavior: 'smooth'
      });
      await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));
    }
  }
}

// Simulate keyboard activity (occasionally)
function simulateKeyboardActivity() {
  const keyEvents = ['keydown', 'keyup'];
  keyEvents.forEach(eventType => {
    const event = new KeyboardEvent(eventType, {
      bubbles: true,
      cancelable: true,
      key: ' ',
      code: 'Space'
    });
    document.dispatchEvent(event);
  });
}

// Wait for page to fully load (longer wait for dynamic content)
function waitForPageLoad() {
  return new Promise((resolve) => {
    if (document.readyState === 'complete') {
      // Wait longer for all scripts and dynamic content to load
      // Real users don't interact immediately
      setTimeout(resolve, 3000 + Math.random() * 2000); // 3-5 seconds
    } else {
      window.addEventListener('load', () => {
        setTimeout(resolve, 3000 + Math.random() * 2000);
      }, { once: true });
    }
  });
}

// Check if we're on a news detail page and should process it
async function checkIfProcessingNewsPage() {
  // Small delay to let page settle
  setTimeout(async () => {
    try {
      console.log('Checking if extraction in progress...');
      // Access storage (with small delay)
      const result = await new Promise((resolve) => {
        setTimeout(() => {
          safeChrome.storage.local.get(['extractionInProgress', 'extractionQueue'], resolve);
        }, 500 + Math.random() * 1000); // Small delay 0.5-1.5 seconds
      });
      
      console.log('Storage result:', result);
      
      if (result.extractionInProgress) {
        isExtracting = true;
        if (result.extractionQueue) {
          extractionQueue = result.extractionQueue;
          originalSearchUrl = extractionQueue.originalSearchUrl;
        }
        
        const url = window.location.href;
        console.log('Current URL:', url, 'Extraction in progress:', result.extractionInProgress);
        
        if (url.includes('NewsDetails.aspx')) {
          // We navigated to a news detail page, process it
          console.log('Detected news detail page, will process after delay');
          // Wait for page to fully load and render
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const waitTime = 10000 + Math.random() * 20000; // 10-30 seconds!
              console.log(`Will process detail page in ${Math.round(waitTime/1000)}s`);
              setTimeout(() => {
                processCurrentNewsPage();
              }, waitTime);
            });
          });
        } else if (url.includes('NewsSearch.aspx')) {
          // We're back on search page, continue with next item
          console.log('Back on search page, will continue extraction');
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const waitTime = 2000; // 2 seconds
              console.log(`Will continue extraction in ${waitTime/1000}s`);
              setTimeout(() => {
                continueExtraction();
              }, waitTime);
            });
          });
        }
      } else {
        console.log('No extraction in progress');
      }
    } catch (e) {
      console.error('Error checking extraction state:', e);
    }
  }, 1000 + Math.random() * 1000); // Initial delay 1-2 seconds
}

// Process the current news detail page we're on
async function processCurrentNewsPage() {
  if (shouldStop) {
    safeChrome.storage.local.set({ extractionInProgress: false });
    return;
  }
  
  console.log('Processing news detail page:', window.location.href);
  
  // CRITICAL: NO Chrome APIs during processing - delay all API calls significantly
  // Wait for page to fully render
  await waitForPageLoad();
  
  // Longer wait - like real user reading
  await new Promise(resolve => setTimeout(resolve, 3000 + Math.random() * 2000)); // 3-5 seconds
  
  // Send update AFTER delay (not during critical navigation)
  setTimeout(() => {
    try {
      chrome.runtime.sendMessage({
        type: 'extractionUpdate',
        state: extractionState,
        log: { message: 'Processing news detail page...', type: 'info' },
        complete: false
      });
    } catch (e) {
      // Silently fail
    }
  }, 5000 + Math.random() * 3000); // Delay 5-8 seconds
  
  // Sometimes scroll back to top (like user re-reading header)
  if (Math.random() > 0.5) {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
    await humanDelay(1, 2);
    window.scrollTo({
      top: document.documentElement.scrollHeight * 0.5,
      behavior: 'smooth'
    });
    await humanDelay(1, 2);
  }
  
  // Simulate multiple mouse movements (like user exploring page)
  for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) {
    simulateMouseMove();
    await humanDelay(0.3, 0.8);
  }
  
  // Simulate keyboard activity occasionally
  if (Math.random() > 0.7) {
    simulateKeyboardActivity();
    await humanDelay(0.5, 1);
  }
  
  // Find PDF links on current page (just collect, don't download)
  const pdfLinks = findPDFLinks(document, window.location.href);
  
  if (pdfLinks.length > 0) {
    extractionState.pdfsFound += pdfLinks.length;
    
    // Store PDF links with metadata
    const pdfData = pdfLinks.map(pdfUrl => ({
      url: pdfUrl,
      newsUrl: window.location.href,
      newsId: window.location.href.match(/NewsID=(\d+)/)?.[1] || 'unknown',
      filename: getFileNameFromUrl(pdfUrl),
      timestamp: new Date().toISOString()
    }));
    
    extractionState.pdfLinks.push(...pdfData);
    
    // Don't use Chrome APIs here - save to local variable only
    console.log(`Found ${pdfLinks.length} PDF link(s) on this page`);
  } else {
    console.log('No PDFs found on this page');
  }
  
  // CRITICAL: Save state AFTER processing, with delay to avoid detection
  // Delay Chrome API calls significantly
  setTimeout(() => {
    try {
      chrome.storage.local.set({ 
        extractionState: extractionState,
        extractionQueue: extractionQueue,
        allPdfLinks: extractionState.pdfLinks
      });
      // Send update after delay
      chrome.runtime.sendMessage({
        type: 'extractionUpdate',
        state: extractionState,
        log: { 
          message: pdfLinks.length > 0 
            ? `Found ${pdfLinks.length} PDF link(s) on this page` 
            : 'No PDFs found on this page', 
          type: pdfLinks.length > 0 ? 'success' : 'info' 
        },
        complete: false
      });
    } catch (e) {
      // Silently fail - don't let Chrome API errors break navigation
    }
  }, 8000 + Math.random() * 4000); // Delay 8-12 seconds after processing
  
  // Wait before going back
  await new Promise(resolve => setTimeout(resolve, 2000)); // 2 seconds
  
  // Navigate back to search page (using browser's native navigation - maintains cookies)
  // Use history.back() which is most natural and maintains all browser state
  if (originalSearchUrl && document.referrer.includes('NewsSearch')) {
    // Use browser back button (most natural - maintains referrer, cookies, etc.)
    window.history.back();
  } else if (originalSearchUrl) {
    // Fallback: direct navigation but set referrer
    const link = document.createElement('a');
    link.href = originalSearchUrl;
    link.click(); // This maintains referrer naturally
  } else {
    window.history.back();
  }
}

// Continue extraction from search page
async function continueExtraction() {
  if (shouldStop) {
    safeChrome.storage.local.set({ extractionInProgress: false });
    isExtracting = false;
    return;
  }
  
  // Load state from storage (synchronously wait for it)
  const storageData = await new Promise((resolve) => {
    safeChrome.storage.local.get(['extractionQueue', 'extractionState'], resolve);
  });
  
  if (storageData.extractionQueue) {
    extractionQueue = storageData.extractionQueue;
    originalSearchUrl = extractionQueue.originalSearchUrl;
  }
  if (storageData.extractionState) {
    extractionState = storageData.extractionState;
  }
  
  // Check if we've processed all news items on current page
  if (extractionQueue.currentNewsIndex >= extractionQueue.newsLinks.length) {
    // Move to next page
    extractionQueue.currentPage++;
    extractionQueue.currentNewsIndex = 0;
    extractionState.pagesProcessed++;
    
    if (extractionQueue.currentPage > extractionQueue.totalPages) {
      // All done!
      isExtracting = false;
      
      // Save final list of all PDF links
      chrome.storage.local.set({ 
        extractionInProgress: false,
        allPdfLinks: extractionState.pdfLinks,
        extractionComplete: true
      });
      
      sendUpdate(`Extraction complete! Found ${extractionState.pdfsFound} PDF links total`, 'success', true);
      
      // Export PDF links
      exportPdfLinks(extractionState.pdfLinks);
      return;
    }
    
    // Navigate to next page
    await navigateToPage(extractionQueue.currentPage);
    await waitForPageLoad();
    
    // Extract news links from new page
    extractionQueue.newsLinks = extractNewsLinks();
    extractionQueue.originalSearchUrl = window.location.href;
    chrome.storage.local.set({ 
      extractionQueue: extractionQueue,
      extractionState: extractionState
    });
    sendUpdate(`Page ${extractionQueue.currentPage}: Found ${extractionQueue.newsLinks.length} news items`, 'info');
    
    // Continue with first item on new page
    await humanDelay(1, 2);
    await continueExtraction();
    return;
  }
  
  // Process next news item
  if (extractionQueue.currentNewsIndex < extractionQueue.newsLinks.length) {
    const newsUrl = extractionQueue.newsLinks[extractionQueue.currentNewsIndex];
    extractionQueue.currentNewsIndex++;
    
    // CRITICAL: Delay Chrome API calls - don't call during navigation
    // Save state with delay to avoid detection
    setTimeout(() => {
      try {
        chrome.storage.local.set({ 
          extractionQueue: extractionQueue,
          extractionState: extractionState
        });
      } catch (e) {
        // Silently fail
      }
    }, 1000 + Math.random() * 1000); // Delay 1-2 seconds
    
    console.log(`Processing news item ${extractionQueue.currentNewsIndex}/${extractionQueue.newsLinks.length}:`, newsUrl);
    
    // Don't send update immediately - delay Chrome API calls
    setTimeout(() => {
      try {
        chrome.runtime.sendMessage({
          type: 'extractionUpdate',
          state: extractionState,
          log: { 
            message: `Processing news item ${extractionQueue.currentNewsIndex}/${extractionQueue.newsLinks.length}`, 
            type: 'info' 
          },
          complete: false
        });
      } catch (e) {
        // Silently fail
      }
    }, 500 + Math.random() * 500);
    
    // Short wait before clicking
    await new Promise(resolve => setTimeout(resolve, 2000)); // 2 seconds
    
    // Sometimes scroll back up (like user re-checking something)
    if (Math.random() > 0.7) {
      window.scrollTo({
        top: document.documentElement.scrollHeight * 0.3,
        behavior: 'smooth'
      });
      await humanDelay(1, 2);
    }
    
    // Simulate mouse movement (multiple times)
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      simulateMouseMove();
      await humanDelay(0.3, 0.8);
    }
    
    // Find the news link
    console.log('Looking for news link:', newsUrl);
    const allLinks = Array.from(document.querySelectorAll('a'));
    console.log('Total links on page:', allLinks.length);
    
    const newsLinkElement = allLinks.find(link => {
      const href = link.getAttribute('href') || link.href;
      const matches = href === newsUrl || href.includes(newsUrl.split('=').pop());
      if (matches) {
        console.log('Found matching link:', href);
      }
      return matches;
    });
    
    if (newsLinkElement) {
      console.log('News link element found, preparing to click');
      // Scroll into view (like user scrolling to find the link)
      newsLinkElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await new Promise(resolve => setTimeout(resolve, 2000)); // 2 seconds wait
      
      // Sometimes hover over other links first (like user exploring)
      if (Math.random() > 0.6) {
        const nearbyLinks = Array.from(document.querySelectorAll('a'))
          .filter(link => {
            const rect = link.getBoundingClientRect();
            const targetRect = newsLinkElement.getBoundingClientRect();
            return Math.abs(rect.top - targetRect.top) < 200 && link !== newsLinkElement;
          })
          .slice(0, 2);
        
        for (const nearbyLink of nearbyLinks) {
          const hoverEvent = new MouseEvent('mouseover', {
            view: window,
            bubbles: true,
            cancelable: true
          });
          nearbyLink.dispatchEvent(hoverEvent);
          await humanDelay(0.2, 0.5);
          
          const mouseOut = new MouseEvent('mouseout', {
            view: window,
            bubbles: true,
            cancelable: true
          });
          nearbyLink.dispatchEvent(mouseOut);
          await humanDelay(0.2, 0.5);
        }
      }
      
      // Now hover over the target link
      const mouseOver = new MouseEvent('mouseover', {
        view: window,
        bubbles: true,
        cancelable: true
      });
      newsLinkElement.dispatchEvent(mouseOver);
      await new Promise(resolve => setTimeout(resolve, 1000)); // 1 second hover
      
      // Sometimes "change mind" and move mouse away, then come back
      if (Math.random() > 0.7) { // 30% chance (less often)
        const mouseOut = new MouseEvent('mouseout', {
          view: window,
          bubbles: true,
          cancelable: true
        });
        newsLinkElement.dispatchEvent(mouseOut);
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Come back
        newsLinkElement.dispatchEvent(mouseOver);
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      
      // 2 second delay before clicking (like user deciding)
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 1000)); // 2-3 seconds
      
      // CRITICAL: Use ONLY native click() - no synthetic events!
      // Since manual click() works in console, use only that
      console.log('👆 Clicking link using native click() only:', newsLinkElement.href);
      
      // Just use the native click method - simplest and most natural
      newsLinkElement.click();
      
      console.log('✅ Native click() triggered, page should navigate');
      
      // The page will navigate, and checkIfProcessingNewsPage will handle it
    } else {
      // Fallback: create a link element and click it (maintains referrer)
      console.log('Link element not found, using fallback navigation');
      await humanDelay(2, 3);
      const link = document.createElement('a');
      link.href = newsUrl;
      link.style.display = 'none';
      document.body.appendChild(link);
      console.log('Clicking fallback link to:', newsUrl);
      link.click();
      document.body.removeChild(link);
    }
  }
}

// Listen for messages from popup
console.log('📡 Setting up message listener...');
try {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('📨 Message received:', message.action);
    try {
      if (message.action === 'startExtraction') {
        startExtraction(message.options);
        sendResponse({ success: true });
      } else if (message.action === 'stopExtraction') {
        shouldStop = true;
        isExtracting = false;
        safeChrome.storage.local.set({ extractionInProgress: false });
        sendResponse({ success: true });
      } else if (message.action === 'testExtraction') {
        // Test mode from popup
        console.log('Running test extraction...');
        const newsLinks = extractNewsLinks();
        const totalPages = getTotalPages();
        console.log('Test results:', { newsLinks: newsLinks.length, totalPages });
        sendResponse({ newsLinks: newsLinks.length, totalPages, sampleLink: newsLinks[0] });
        
        // Test PDF extraction from first link
        if (newsLinks.length > 0) {
          extractPDFsFromNewsPage(newsLinks[0], { autoDownload: false, openPages: false })
            .then(pdfs => {
              console.log('Test PDFs found:', pdfs);
              chrome.runtime.sendMessage({
                type: 'testResults',
                pdfs: pdfs,
                pdfUrl: pdfs.length > 0 ? pdfs[0] : null
              });
            });
        }
      }
      return true; // Keep channel open for async response
    } catch (error) {
      console.error('Error handling message:', error);
      sendResponse({ success: false, error: error.message });
      return true;
    }
  });
  console.log('✅ Message listener set up successfully');
} catch (error) {
  console.error('❌ Failed to set up message listener:', error);
}

async function startExtraction(options = {}) {
  if (isExtracting) return;
  
  isExtracting = true;
  shouldStop = false;
  extractionState = {
    pagesProcessed: 0,
    totalPages: 0,
    pdfsFound: 0,
    pdfsDownloaded: 0,
    currentPage: 1,
    pdfLinks: []
  };
  
  // Store original search URL (for navigation back - maintains cookies)
  originalSearchUrl = window.location.href;
  
  try {
    // Wait for page to be ready
    await waitForPageLoad();
    
    // Simulate user reading the search results first (important!)
    await simulateReading();
    await humanDelay(2, 4); // Additional reading time
    
    // First, get total number of pages
    const totalPages = await getTotalPages();
    extractionState.totalPages = totalPages;
    extractionQueue.totalPages = totalPages;
    extractionQueue.currentPage = 1;
    extractionQueue.currentNewsIndex = 0;
    extractionQueue.newsLinks = extractNewsLinks();
    extractionQueue.options = options;
    extractionQueue.originalSearchUrl = originalSearchUrl;
    
    // Save state to storage (persists across page navigations)
    chrome.storage.local.set({
      extractionInProgress: true,
      extractionQueue: extractionQueue,
      extractionState: extractionState
    });
    
    sendUpdate('Found ' + totalPages + ' pages to process');
    sendUpdate(`Page 1: Found ${extractionQueue.newsLinks.length} news items`);
    
    // Wait a bit before starting (like user deciding what to click)
    await humanDelay(2, 3);
    
    // Start processing (human-like approach)
    await continueExtraction();
    
  } catch (error) {
    sendUpdate('Error: ' + error.message, 'error');
    console.error('Extraction error:', error);
    isExtracting = false;
    safeChrome.storage.local.set({ extractionInProgress: false });
  }
}

function getTotalPages() {
  return new Promise((resolve) => {
    // Look for pagination elements - EGX specific patterns
    const paginationSelectors = [
      '.pagination a',
      '.pager a',
      'a[href*="Page$"]',
      'a[href*="__doPostBack"][href*="Page$"]',
      'table a[href*="Page$"]',
      '.gridPager a',
      '.AspNetPager a',
      'a[onclick*="Page"]'
    ];
    
    let maxPage = 1;
    const pageNumbers = new Set();
    
    // First, try to find all page number links
    for (const selector of paginationSelectors) {
      try {
        const links = document.querySelectorAll(selector);
        links.forEach(link => {
          const text = link.textContent.trim();
          const href = link.getAttribute('href') || '';
          const onclick = link.getAttribute('onclick') || '';
          
          // Try to extract page number from various sources
          let pageNum = null;
          
          // From text content (e.g., "1", "2", "3")
          if (/^\d+$/.test(text)) {
            pageNum = parseInt(text);
          }
          
          // From href (e.g., "Page$2", "__doPostBack('','Page$2')")
          if (!pageNum) {
            const hrefMatch = href.match(/Page\$(\d+)/i) || href.match(/Page[=:](\d+)/i);
            if (hrefMatch) {
              pageNum = parseInt(hrefMatch[1]);
            }
          }
          
          // From onclick
          if (!pageNum) {
            const onclickMatch = onclick.match(/Page\$(\d+)/i) || onclick.match(/Page[=:](\d+)/i);
            if (onclickMatch) {
              pageNum = parseInt(onclickMatch[1]);
            }
          }
          
          if (pageNum && pageNum > 0) {
            pageNumbers.add(pageNum);
            if (pageNum > maxPage) maxPage = pageNum;
          }
        });
      } catch (e) {
        // Continue with next selector
      }
    }
    
    // Also check for "Next" or "Last" buttons to infer total pages
    const allLinks = document.querySelectorAll('a');
    let hasNext = false;
    let lastPageHint = null;
    
    allLinks.forEach(link => {
      const text = link.textContent.toLowerCase().trim();
      const href = link.getAttribute('href') || '';
      
      if (text.includes('next') || text.includes('>') || text.includes('»')) {
        hasNext = true;
      }
      
      if (text.includes('last')) {
        const match = href.match(/Page\$(\d+)/i);
        if (match) {
          lastPageHint = parseInt(match[1]);
        }
      }
    });
    
    // Use last page hint if found
    if (lastPageHint && lastPageHint > maxPage) {
      maxPage = lastPageHint;
    }
    
    // If we found pagination but maxPage is still 1, check if there are many results
    if (maxPage === 1 && hasNext) {
      const newsItems = extractNewsLinks();
      // If there are many items, likely multiple pages - we'll discover as we go
      if (newsItems.length >= 10) {
        // Set a reasonable upper limit, will stop when no more pages found
        maxPage = 50;
      }
    }
    
    // If still 1, check pagination info text (e.g., "Page 1 of 5")
    const pageInfoText = Array.from(document.querySelectorAll('*')).find(el => {
      const text = el.textContent || '';
      return /page\s+\d+\s+of\s+(\d+)/i.test(text);
    });
    
    if (pageInfoText) {
      const match = pageInfoText.textContent.match(/page\s+\d+\s+of\s+(\d+)/i);
      if (match) {
        maxPage = parseInt(match[1]);
      }
    }
    
    resolve(Math.max(maxPage, 1));
  });
}

function extractNewsLinks() {
  const links = [];
  const seenUrls = new Set();
  
  // EGX-specific selectors for news item links
  const selectors = [
    'a[href*="NewsDetails"]',
    'a[href*="NewsDetail"]',
    'a[href*="NewsDetails.aspx"]',
    'a[href*="NewsDetail.aspx"]',
    'table a[href*="News"]',
    'tr a[href*="News"]',
    '.news-item a',
    '.news-link',
    'td a[href*="News"]',
    '[id*="News"] a',
    '[class*="news"] a'
  ];
  
  for (const selector of selectors) {
    try {
      const elements = document.querySelectorAll(selector);
      elements.forEach(el => {
        const href = el.getAttribute('href');
        if (href && href.includes('News')) {
          // Convert relative URLs to absolute
          let absoluteUrl;
          try {
            absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, window.location.origin).href;
            
            // Only add if it's a news detail page and not already seen
            if (absoluteUrl.includes('News') && !seenUrls.has(absoluteUrl)) {
              seenUrls.add(absoluteUrl);
              links.push(absoluteUrl);
            }
          } catch (e) {
            // Skip invalid URLs
          }
        }
      });
    } catch (e) {
      // Continue with next selector
    }
  }
  
  // Also check table rows for news links (common in EGX)
  try {
    const tableRows = document.querySelectorAll('table tr, .gridView tr, [id*="GridView"] tr');
    tableRows.forEach(row => {
      const linksInRow = row.querySelectorAll('a[href*="News"]');
      linksInRow.forEach(link => {
        const href = link.getAttribute('href');
        if (href) {
          try {
            const absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, window.location.origin).href;
            if (!seenUrls.has(absoluteUrl)) {
              seenUrls.add(absoluteUrl);
              links.push(absoluteUrl);
            }
          } catch (e) {
            // Skip invalid URLs
          }
        }
      });
    });
  } catch (e) {
    // Continue
  }
  
  return links;
}

async function navigateToPage(pageNum) {
  return new Promise(async (resolve) => {
    // Simulate user looking at pagination (scroll to bottom)
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'smooth'
    });
    await humanDelay(2, 3); // Wait after scrolling
    
    // Simulate mouse movement
    simulateMouseMove();
    await humanDelay(0.5, 1);
    
    let clicked = false;
    
    // Try to find link by href pattern first
    const allLinks = document.querySelectorAll('a');
    
    for (const link of allLinks) {
      const href = link.getAttribute('href') || '';
      const text = link.textContent.trim();
      const onclick = link.getAttribute('onclick') || '';
      
      // Check if this is the page link
      if (href.includes(`Page$${pageNum}`) || 
          text === pageNum.toString() ||
          onclick.includes(`Page$${pageNum}`)) {
        
        // Scroll into view (human-like)
        link.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await humanDelay(1, 2); // Wait after scrolling
        
        // Simulate hover
        const mouseOver = new MouseEvent('mouseover', {
          view: window,
          bubbles: true,
          cancelable: true
        });
        link.dispatchEvent(mouseOver);
        await humanDelay(0.3, 0.8);
        
        // Click the link using natural method with coordinates
        const rect = link.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        
        const clickEvent = new MouseEvent('click', {
          view: window,
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y,
          detail: 1
        });
        
        link.dispatchEvent(new MouseEvent('mousedown', {
          view: window,
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y
        }));
        
        await new Promise(resolve => setTimeout(resolve, 10 + Math.random() * 20));
        
        link.dispatchEvent(new MouseEvent('mouseup', {
          view: window,
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: 0,
          clientX: x,
          clientY: y
        }));
        
        await new Promise(resolve => setTimeout(resolve, 10 + Math.random() * 20));
        
        link.dispatchEvent(clickEvent);
        link.click(); // Native click
        clicked = true;
        break;
      }
    }
    
    // Fallback: try programmatic navigation (still maintains cookies)
    if (!clicked) {
      try {
        if (typeof __doPostBack !== 'undefined') {
          __doPostBack('', `Page$${pageNum}`);
          clicked = true;
        }
      } catch (e) {
        // Direct URL navigation as last resort (maintains cookies)
        // Use link element to maintain referrer and browser context
        const url = new URL(window.location.href);
        url.searchParams.set('Page$', pageNum.toString());
        const link = document.createElement('a');
        link.href = url.href;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        clicked = true;
      }
    }
    
    // Wait for page to load
    await waitForPageLoad();
    resolve();
  });
}

// WaitForPageLoad is now defined above with checkIfProcessingNewsPage

// extractPDFsFromNewsPage is no longer used - we navigate to pages instead
// This function is kept for backward compatibility but won't be called
async function extractPDFsFromNewsPage(newsUrl, options) {
  // This should not be called in the new human-like approach
  // But kept as fallback
  return fetchPDFsFromUrl(newsUrl);
}

function fetchPDFsFromUrl(url) {
  console.log('📥 Fetching PDFs from:', url);
  return fetch(url)
    .then(response => {
      if (!response.ok) {
        console.log('❌ Fetch failed:', response.status, response.statusText);
        throw new Error('Failed to fetch');
      }
      return response.text();
    })
    .then(html => {
      console.log('✅ Fetched HTML, length:', html.length);
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const pdfs = findPDFLinks(doc, url);  // Pass URL for base resolution
      console.log(`📄 Found ${pdfs.length} PDFs from ${url}`);
      return pdfs;
    })
    .catch(error => {
      console.log('❌ Error fetching:', error.message);
      return [];
    });
}

function findPDFLinks(doc = document, baseUrl = null) {
  const pdfLinks = [];
  const seenUrls = new Set();
  
  // Determine base URL for resolving relative URLs
  const origin = baseUrl ? new URL(baseUrl).origin : 
                 (doc.defaultView?.location?.origin || window.location.origin);
  
  console.log('🔍 Searching for PDFs in document...', 'Origin:', origin);
  
  // Strategy 1: Direct PDF file links (most reliable)
  const directPDFSelectors = [
    'a[href$=".pdf"]',
    'a[href$=".PDF"]',
    'a[href*=".pdf"]',
    'a[href*=".PDF"]',
    'a[href*="/downloads/"]',  // EGX specific: /downloads/Bulletins/...
    'a[href*="/Downloads/"]',
    'a[href*="/Bulletins/"]'
  ];
  
  for (const selector of directPDFSelectors) {
    try {
      const elements = doc.querySelectorAll(selector);
      if (elements.length > 0) {
        console.log(`Found ${elements.length} elements with selector: ${selector}`);
      }
      elements.forEach(el => {
        const href = el.getAttribute('href');
        if (href) {
          try {
            // Convert to absolute URL
            let absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, origin).href;
            
            // Check if it's actually a PDF (ends with .pdf or contains /downloads/ or /Bulletins/)
            if (absoluteUrl.toLowerCase().includes('.pdf') || 
                absoluteUrl.includes('/downloads/') || 
                absoluteUrl.includes('/Bulletins/')) {
              if (!seenUrls.has(absoluteUrl)) {
                seenUrls.add(absoluteUrl);
                pdfLinks.push(absoluteUrl);
                console.log('✅ Found PDF:', absoluteUrl);
              }
            }
          } catch (e) {
            console.log('Error processing URL:', href, e.message);
          }
        }
      });
    } catch (e) {
      console.log('Error with selector:', selector, e.message);
    }
  }
  
  // Strategy 2: Check ALL links for PDF indicators (broader search)
  try {
    const allLinks = doc.querySelectorAll('a[href]');
    console.log(`Checking ${allLinks.length} total links for PDFs...`);
    
    allLinks.forEach(link => {
      const href = link.getAttribute('href');
      if (!href) return;
      
      const text = (link.textContent || '').toLowerCase();
      const title = (link.getAttribute('title') || '').toLowerCase();
      const hrefLower = href.toLowerCase();
      
      // Check if link is a PDF based on various indicators
      const isPDF = hrefLower.includes('.pdf') || 
                   hrefLower.includes('/downloads/') ||
                   hrefLower.includes('/bulletins/') ||
                   hrefLower.includes('/pdf/') ||
                   text.includes('pdf') ||
                   text.includes('download') ||
                   title.includes('pdf') ||
                   (text.match(/\d+\s*kb/i) && (text.includes('release') || text.includes('document')));
      
      if (isPDF) {
          try {
            let absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, origin).href;
            
            // Ensure it's actually a PDF URL
            if (absoluteUrl.toLowerCase().includes('.pdf') || absoluteUrl.includes('/downloads/')) {
              if (!seenUrls.has(absoluteUrl)) {
                seenUrls.add(absoluteUrl);
                pdfLinks.push(absoluteUrl);
                console.log('✅ Found PDF link:', absoluteUrl, 'Text:', text.substring(0, 50));
              }
            }
          } catch (e) {
            // Skip invalid URLs
          }
      }
    });
  } catch (e) {
    console.log('Error checking all links:', e.message);
  }
  
  // Strategy 3: Look for links near PDF icons/images
  try {
    const pdfImages = doc.querySelectorAll('img[src*="pdf"], img[alt*="pdf"], img[title*="pdf"], img[src*="PDF"]');
    pdfImages.forEach(img => {
      // Check parent link
      const parentLink = img.closest('a');
      if (parentLink) {
        const href = parentLink.getAttribute('href');
        if (href) {
          try {
            let absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, origin).href;
            if (!seenUrls.has(absoluteUrl)) {
              seenUrls.add(absoluteUrl);
              pdfLinks.push(absoluteUrl);
              console.log('✅ Found PDF via image:', absoluteUrl);
            }
          } catch (e) {
            // Skip invalid URLs
          }
        }
      }
      
      // Check next sibling link
      let nextSibling = img.nextElementSibling;
      if (nextSibling && nextSibling.tagName === 'A') {
        const href = nextSibling.getAttribute('href');
        if (href && (href.includes('.pdf') || href.includes('/downloads/'))) {
          try {
            let absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, origin).href;
            if (!seenUrls.has(absoluteUrl)) {
              seenUrls.add(absoluteUrl);
              pdfLinks.push(absoluteUrl);
              console.log('✅ Found PDF via sibling:', absoluteUrl);
            }
          } catch (e) {
            // Skip invalid URLs
          }
        }
      }
    });
  } catch (e) {
    console.log('Error checking PDF images:', e.message);
  }
  
  // Strategy 4: Look in common download sections (bottom of page)
  try {
    const bottomSections = doc.querySelectorAll('div:last-child, footer, [class*="download"], [id*="download"]');
    bottomSections.forEach(section => {
      const links = section.querySelectorAll('a[href]');
      links.forEach(link => {
        const href = link.getAttribute('href');
        if (href && (href.includes('.pdf') || href.includes('/downloads/'))) {
          try {
            let absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, origin).href;
            if (!seenUrls.has(absoluteUrl)) {
              seenUrls.add(absoluteUrl);
              pdfLinks.push(absoluteUrl);
              console.log('✅ Found PDF in bottom section:', absoluteUrl);
            }
          } catch (e) {
            // Skip invalid URLs
          }
        }
      });
    });
  } catch (e) {
    console.log('Error checking bottom sections:', e.message);
  }
  
  console.log(`📄 Total PDFs found: ${pdfLinks.length}`);
  return pdfLinks;
}

async function downloadPDF(pdfUrl) {
  return new Promise((resolve) => {
    safeChrome.runtime.sendMessage({
      type: 'downloadPDF',
      url: pdfUrl
    }, (response) => {
      resolve(response);
    });
  });
}

function getFileNameFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    const fileName = pathname.split('/').pop() || 'document.pdf';
    return decodeURIComponent(fileName);
  } catch (e) {
    return 'document.pdf';
  }
}

// Export PDF links to downloadable format
function exportPdfLinks(pdfLinks) {
  // Create JSON export
  const jsonData = JSON.stringify(pdfLinks, null, 2);
  
  // Create CSV export
  const csvHeader = 'News URL,News ID,PDF URL,Filename,Timestamp\n';
  const csvRows = pdfLinks.map(pdf => {
    const newsUrl = pdf.newsUrl || '';
    const newsId = pdf.newsId || '';
    const pdfUrl = pdf.url || '';
    const filename = pdf.filename || '';
    const timestamp = pdf.timestamp || '';
    return `"${newsUrl}","${newsId}","${pdfUrl}","${filename}","${timestamp}"`;
  }).join('\n');
  const csvData = csvHeader + csvRows;
  
  // Create simple text list (just URLs)
  const textData = pdfLinks.map(pdf => pdf.url).join('\n');
  
  // Save all formats to storage
  chrome.storage.local.set({
    pdfLinksJson: jsonData,
    pdfLinksCsv: csvData,
    pdfLinksText: textData,
    pdfLinksCount: pdfLinks.length
  });
  
  console.log(`✅ Exported ${pdfLinks.length} PDF links`);
  sendUpdate(`Exported ${pdfLinks.length} PDF links (JSON, CSV, TXT formats)`, 'success');
}

function sendUpdate(message, type = 'info', complete = false) {
  // Save state to storage
  chrome.storage.local.set({ extractionState: extractionState });
  
  safeChrome.runtime.sendMessage({
    type: 'extractionUpdate',
    state: extractionState,
    log: { message, type },
    complete
  });
}

// Also handle direct PDF extraction if message received
safeChrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'extractPDFs') {
    const pdfs = findPDFLinks(document, window.location.href);
    console.log('Extracted PDFs from current page:', pdfs);
    sendResponse({ pdfs });
  }
  return true;
});

