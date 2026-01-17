// Download PDFs using Playwright with stealth mode
// Install: npm install playwright playwright-extra puppeteer-extra-plugin-stealth

const { chromium } = require('playwright-extra');
const stealth = require('puppeteer-extra-plugin-stealth')();

const pdfUrls = [
  "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/328653_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332706_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332707_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332710_1.pdf"
];

async function downloadPDFs() {
  console.log('🚀 Starting Playwright with stealth mode...');
  
  // Launch browser with stealth settings
  const browser = await chromium.launch({
    headless: false, // Show browser to avoid headless detection
    args: [
      '--disable-blink-features=AutomationControlled',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-web-security',
      '--disable-features=IsolateOrigins,site-per-process'
    ]
  });
  
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
    acceptDownloads: true,
    extraHTTPHeaders: {
      'Accept-Language': 'en-US,en;q=0.9'
    }
  });
  
  // Mask automation
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    window.chrome = { runtime: {} };
  });
  
  const page = await context.newPage();
  
  try {
    // First, visit the main page to establish session
    console.log('🔐 Establishing session...');
    await page.goto('https://www.egx.com.eg/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000 + Math.random() * 2000);
    
    // Visit news search page
    console.log('📄 Visiting news search page...');
    await page.goto('https://www.egx.com.eg/en/NewsSearch.aspx', { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000 + Math.random() * 2000);
    
    // Download each PDF
    for (let i = 0; i < pdfUrls.length; i++) {
      const url = pdfUrls[i];
      const filename = url.split('/').pop();
      
      console.log(`\n📥 [${i + 1}/${pdfUrls.length}] Downloading: ${filename}`);
      
      try {
        // Navigate to PDF URL
        console.log('   Navigating to PDF...');
        const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
        await page.goto(url, { waitUntil: 'commit', timeout: 30000 });
        
        const download = await downloadPromise;
        const path = `egx_pdfs/${filename}`;
        await download.saveAs(path);
        
        console.log(`✅ Success: ${filename}`);
      } catch (error) {
        console.error(`❌ Failed: ${filename} - ${error.message}`);
      }
      
      // Wait between downloads (3-6 seconds)
      if (i < pdfUrls.length - 1) {
        const delay = 3000 + Math.random() * 3000;
        console.log(`⏳ Waiting ${(delay/1000).toFixed(1)}s...`);
        await page.waitForTimeout(delay);
      }
    }
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    console.log('\n✅ Closing browser...');
    await browser.close();
  }
}

downloadPDFs().catch(console.error);


