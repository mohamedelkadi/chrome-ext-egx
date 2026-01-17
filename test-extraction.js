// Test script to run in browser console on EGX news search page
// This will help verify the extraction logic works

console.log('=== Testing EGX PDF Extraction ===');

// Test 1: Find news links
function testExtractNewsLinks() {
  console.log('\n--- Test 1: Extracting News Links ---');
  const links = [];
  const seenUrls = new Set();
  
  const selectors = [
    'a[href*="NewsDetails"]',
    'a[href*="NewsDetail"]',
    'a[href*="NewsDetails.aspx"]',
    'a[href*="NewsDetail.aspx"]',
    'table a[href*="News"]',
    'tr a[href*="News"]',
    'td a[href*="News"]'
  ];
  
  for (const selector of selectors) {
    try {
      const elements = document.querySelectorAll(selector);
      console.log(`Selector "${selector}": Found ${elements.length} elements`);
      elements.forEach(el => {
        const href = el.getAttribute('href');
        if (href && href.includes('News')) {
          let absoluteUrl;
          try {
            absoluteUrl = href.startsWith('http') 
              ? href 
              : new URL(href, window.location.origin).href;
            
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
      console.log(`Error with selector "${selector}":`, e.message);
    }
  }
  
  // Also check table rows
  try {
    const tableRows = document.querySelectorAll('table tr, .gridView tr, [id*="GridView"] tr');
    console.log(`Found ${tableRows.length} table rows`);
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
    console.log('Error checking table rows:', e.message);
  }
  
  console.log(`Total unique news links found: ${links.length}`);
  if (links.length > 0) {
    console.log('Sample links:', links.slice(0, 3));
  }
  return links;
}

// Test 2: Find pagination
function testGetTotalPages() {
  console.log('\n--- Test 2: Finding Pagination ---');
  let maxPage = 1;
  const pageNumbers = new Set();
  
  const paginationSelectors = [
    '.pagination a',
    '.pager a',
    'a[href*="Page$"]',
    'a[href*="__doPostBack"][href*="Page$"]',
    'table a[href*="Page$"]',
    '.gridPager a',
    '.AspNetPager a'
  ];
  
  for (const selector of paginationSelectors) {
    try {
      const links = document.querySelectorAll(selector);
      if (links.length > 0) {
        console.log(`Selector "${selector}": Found ${links.length} links`);
      }
      links.forEach(link => {
        const text = link.textContent.trim();
        const href = link.getAttribute('href') || '';
        const onclick = link.getAttribute('onclick') || '';
        
        let pageNum = null;
        
        if (/^\d+$/.test(text)) {
          pageNum = parseInt(text);
        }
        
        if (!pageNum) {
          const hrefMatch = href.match(/Page\$(\d+)/i) || href.match(/Page[=:](\d+)/i);
          if (hrefMatch) {
            pageNum = parseInt(hrefMatch[1]);
          }
        }
        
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
      // Continue
    }
  }
  
  // Check for "Next" button
  const allLinks = document.querySelectorAll('a');
  let hasNext = false;
  allLinks.forEach(link => {
    const text = link.textContent.toLowerCase().trim();
    if (text.includes('next') || text.includes('>') || text.includes('»')) {
      hasNext = true;
      console.log('Found "Next" button');
    }
  });
  
  // Check for page info text
  const pageInfoText = Array.from(document.querySelectorAll('*')).find(el => {
    const text = el.textContent || '';
    return /page\s+\d+\s+of\s+(\d+)/i.test(text);
  });
  
  if (pageInfoText) {
    const match = pageInfoText.textContent.match(/page\s+\d+\s+of\s+(\d+)/i);
    if (match) {
      maxPage = parseInt(match[1]);
      console.log(`Found page info: ${match[0]}`);
    }
  }
  
  console.log(`Max page found: ${maxPage}`);
  console.log(`Page numbers found:`, Array.from(pageNumbers).sort((a, b) => a - b));
  return maxPage;
}

// Test 3: Test fetching a news page and finding PDFs
async function testExtractPDFsFromNewsPage(newsUrl) {
  console.log(`\n--- Test 3: Testing PDF Extraction from News Page ---`);
  console.log(`Testing URL: ${newsUrl}`);
  
  try {
    const response = await fetch(newsUrl);
    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    
    const pdfLinks = [];
    const seenUrls = new Set();
    
    const selectors = [
      'a[href$=".pdf"]',
      'a[href$=".PDF"]',
      'a[href*=".pdf"]',
      'a[href*=".PDF"]',
      'iframe[src*=".pdf"]',
      'embed[src*=".pdf"]',
      'object[data*=".pdf"]'
    ];
    
    for (const selector of selectors) {
      const elements = doc.querySelectorAll(selector);
      if (elements.length > 0) {
        console.log(`Found ${elements.length} elements with selector: ${selector}`);
      }
      elements.forEach(el => {
        let url = el.getAttribute('href') || el.getAttribute('src') || el.getAttribute('data');
        if (url) {
          try {
            if (!url.startsWith('http')) {
              url = new URL(url, window.location.origin).href;
            }
            if (!seenUrls.has(url)) {
              seenUrls.add(url);
              pdfLinks.push(url);
            }
          } catch (e) {
            // Skip invalid URLs
          }
        }
      });
    }
    
    // Check all links
    const allLinks = doc.querySelectorAll('a');
    allLinks.forEach(link => {
      const href = link.getAttribute('href');
      const text = link.textContent.toLowerCase();
      
      if (href && (href.includes('.pdf') || text.includes('pdf') || text.includes('download'))) {
        try {
          const absoluteUrl = href.startsWith('http') 
            ? href 
            : new URL(href, window.location.origin).href;
          if (!seenUrls.has(absoluteUrl)) {
            seenUrls.add(absoluteUrl);
            pdfLinks.push(absoluteUrl);
          }
        } catch (e) {
          // Skip invalid URLs
        }
      }
    });
    
    console.log(`Found ${pdfLinks.length} PDF links`);
    if (pdfLinks.length > 0) {
      console.log('PDF links:', pdfLinks);
    }
    return pdfLinks;
  } catch (error) {
    console.error('Error fetching news page:', error);
    return [];
  }
}

// Run all tests
async function runTests() {
  const newsLinks = testExtractNewsLinks();
  const totalPages = testGetTotalPages();
  
  if (newsLinks.length > 0) {
    console.log(`\n--- Testing PDF extraction from first news item ---`);
    const pdfs = await testExtractPDFsFromNewsPage(newsLinks[0]);
    
    if (pdfs.length > 0) {
      console.log('\n✅ SUCCESS: Found PDFs!');
      console.log('First PDF URL:', pdfs[0]);
      return { success: true, pdfUrl: pdfs[0] };
    } else {
      console.log('\n⚠️  No PDFs found in first news item, trying another...');
      if (newsLinks.length > 1) {
        const pdfs2 = await testExtractPDFsFromNewsPage(newsLinks[1]);
        if (pdfs2.length > 0) {
          console.log('\n✅ SUCCESS: Found PDFs in second news item!');
          console.log('PDF URL:', pdfs2[0]);
          return { success: true, pdfUrl: pdfs2[0] };
        }
      }
    }
  }
  
  console.log('\n❌ No PDFs found in tested news items');
  return { success: false };
}

// Export for use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { runTests, testExtractNewsLinks, testGetTotalPages, testExtractPDFsFromNewsPage };
} else {
  // Run in browser
  runTests().then(result => {
    console.log('\n=== Test Complete ===');
    console.log('Result:', result);
  });
}



