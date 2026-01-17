// Multiple methods to download PDFs bypassing bot protection
// Run this in browser console on EGX page

const pdfUrls = [
  "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/328653_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332706_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332707_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332710_1.pdf"
];

// Method 1: Direct download using chrome.downloads API (if extension context)
async function downloadViaExtension(url, index) {
  return new Promise((resolve) => {
    if (typeof chrome !== 'undefined' && chrome.downloads) {
      chrome.downloads.download({
        url: url,
        filename: url.split('/').pop(),
        saveAs: false
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error(`Method 1 (Extension) failed for ${url}:`, chrome.runtime.lastError);
          resolve(false);
        } else {
          console.log(`✅ Method 1 (Extension) success: ${url}`);
          resolve(true);
        }
      });
    } else {
      resolve(false);
    }
  });
}

// Method 2: Create link and click (most natural)
function downloadViaLinkClick(url, index) {
  return new Promise((resolve) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = url.split('/').pop();
    link.style.display = 'none';
    document.body.appendChild(link);
    
    // Small delay before click
    setTimeout(() => {
      link.click();
      document.body.removeChild(link);
      console.log(`✅ Method 2 (Link Click) triggered: ${url}`);
      resolve(true);
    }, 100);
  });
}

// Method 3: Fetch with proper headers and create blob
async function downloadViaFetch(url, index) {
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/pdf,application/octet-stream,*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': 'https://www.egx.com.eg/',
        'User-Agent': navigator.userAgent,
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      },
      credentials: 'include', // Include cookies
      mode: 'cors'
    });
    
    if (response.ok) {
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = url.split('/').pop();
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
      console.log(`✅ Method 3 (Fetch) success: ${url}`);
      return true;
    } else {
      console.error(`Method 3 (Fetch) failed for ${url}:`, response.status);
      return false;
    }
  } catch (error) {
    console.error(`Method 3 (Fetch) error for ${url}:`, error);
    return false;
  }
}

// Method 4: XMLHttpRequest with proper headers
function downloadViaXHR(url, index) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.setRequestHeader('Accept', 'application/pdf,application/octet-stream,*/*');
    xhr.setRequestHeader('Referer', 'https://www.egx.com.eg/');
    xhr.responseType = 'blob';
    xhr.withCredentials = true; // Include cookies
    
    xhr.onload = function() {
      if (xhr.status === 200) {
        const blob = xhr.response;
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = url.split('/').pop();
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
        console.log(`✅ Method 4 (XHR) success: ${url}`);
        resolve(true);
      } else {
        console.error(`Method 4 (XHR) failed for ${url}:`, xhr.status);
        resolve(false);
      }
    };
    
    xhr.onerror = function() {
      console.error(`Method 4 (XHR) error for ${url}`);
      resolve(false);
    };
    
    xhr.send();
  });
}

// Method 5: Hidden iframe (sometimes bypasses protection)
function downloadViaIframe(url, index) {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    
    iframe.onload = function() {
      setTimeout(() => {
        document.body.removeChild(iframe);
        console.log(`✅ Method 5 (Iframe) triggered: ${url}`);
        resolve(true);
      }, 2000);
    };
    
    iframe.onerror = function() {
      document.body.removeChild(iframe);
      console.error(`Method 5 (Iframe) error for ${url}`);
      resolve(false);
    };
    
    // Timeout fallback
    setTimeout(() => {
      if (iframe.parentNode) {
        document.body.removeChild(iframe);
      }
      resolve(false);
    }, 5000);
  });
}

// Method 6: Open in new tab (user can save manually)
function downloadViaNewTab(url, index) {
  const newWindow = window.open(url, '_blank');
  if (newWindow) {
    console.log(`✅ Method 6 (New Tab) opened: ${url}`);
    return true;
  } else {
    console.error(`Method 6 (New Tab) blocked for ${url}`);
    return false;
  }
}

// Try all methods with delays
async function downloadAllPDFs() {
  console.log('🚀 Starting PDF download with multiple methods...');
  console.log(`📄 Total PDFs: ${pdfUrls.length}`);
  
  for (let i = 0; i < pdfUrls.length; i++) {
    const url = pdfUrls[i];
    console.log(`\n📥 Downloading ${i + 1}/${pdfUrls.length}: ${url}`);
    
    let success = false;
    
    // Try Method 1: Extension API (if available)
    if (typeof chrome !== 'undefined' && chrome.downloads) {
      success = await downloadViaExtension(url, i);
      if (success) {
        await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
        continue;
      }
    }
    
    // Try Method 2: Link Click (most natural)
    if (!success) {
      success = await downloadViaLinkClick(url, i);
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
      if (success) continue;
    }
    
    // Try Method 3: Fetch
    if (!success) {
      success = await downloadViaFetch(url, i);
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
      if (success) continue;
    }
    
    // Try Method 4: XHR
    if (!success) {
      success = await downloadViaXHR(url, i);
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
      if (success) continue;
    }
    
    // Try Method 5: Iframe
    if (!success) {
      success = await downloadViaIframe(url, i);
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
      if (success) continue;
    }
    
    // Try Method 6: New Tab (fallback)
    if (!success) {
      downloadViaNewTab(url, i);
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
    }
    
    // Wait between downloads (like real user)
    if (i < pdfUrls.length - 1) {
      const delay = 3000 + Math.random() * 3000; // 3-6 seconds
      console.log(`⏳ Waiting ${Math.round(delay/1000)}s before next download...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  console.log('\n✅ Download process complete!');
}

// Run it
downloadAllPDFs();


