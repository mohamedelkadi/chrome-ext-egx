// Test script to download PDFs using background script
// Run this from popup.js context or background script

const pdfUrls = [
  "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/328653_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332706_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332707_1.pdf",
  "https://www.egx.com.eg/downloads/Bulletins/332710_1.pdf"
];

async function testBackgroundDownload() {
  console.log('🚀 Testing Background Script Download Method');
  console.log(`📄 Total PDFs: ${pdfUrls.length}`);
  
  const results = [];
  
  for (let i = 0; i < pdfUrls.length; i++) {
    const url = pdfUrls[i];
    const filename = url.split('/').pop();
    
    console.log(`\n📥 Downloading ${i + 1}/${pdfUrls.length}: ${filename}`);
    
    try {
      // Send message to background script
      chrome.runtime.sendMessage({
        type: 'downloadPDF',
        url: url,
        filename: filename
      }, (response) => {
        if (chrome.runtime.lastError) {
          console.error(`❌ Error: ${filename} - ${chrome.runtime.lastError.message}`);
          results.push({ url, filename, success: false, error: chrome.runtime.lastError.message });
        } else if (response && response.success) {
          console.log(`✅ Success: ${filename} (Download ID: ${response.downloadId})`);
          results.push({ url, filename, success: true, downloadId: response.downloadId });
        } else {
          console.log(`⚠️ Unknown response for ${filename}:`, response);
          results.push({ url, filename, success: false, error: 'Unknown response' });
        }
      });
      
      // Wait between downloads (3-5 seconds)
      if (i < pdfUrls.length - 1) {
        const delay = 3000 + Math.random() * 2000;
        console.log(`⏳ Waiting ${Math.round(delay/1000)}s before next download...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    } catch (error) {
      console.error(`❌ Exception for ${filename}:`, error);
      results.push({ url, filename, success: false, error: error.message });
    }
  }
  
  // Wait a bit for all responses
  await new Promise(resolve => setTimeout(resolve, 5000));
  
  console.log('\n📊 Download Results:');
  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  console.log(`✅ Successful: ${successful}/${pdfUrls.length}`);
  console.log(`❌ Failed: ${failed}/${pdfUrls.length}`);
  
  results.forEach(result => {
    if (result.success) {
      console.log(`  ✅ ${result.filename}`);
    } else {
      console.log(`  ❌ ${result.filename}: ${result.error}`);
    }
  });
  
  return results;
}

// Run the test
testBackgroundDownload();


