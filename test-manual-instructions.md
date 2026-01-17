# Manual Testing Instructions

Since I cannot directly install Chrome extensions in the browser environment, here are step-by-step instructions to test the extension:

## Step 1: Load the Extension

1. Open Google Chrome
2. Navigate to `chrome://extensions/`
3. Enable "Developer mode" (toggle in top right)
4. Click "Load unpacked"
5. Select the folder: `/Users/mo/work/stockastic/chrome_ext_egx`
6. The extension should appear in your extensions list

## Step 2: Navigate to EGX Website

1. Open a new tab
2. Go to: https://www.egx.com.eg/en/NewsSearch.aspx?com=&word=&from=28/09/2025&to=28/12/2025&isin=&sec_id=20
3. Wait for the page to fully load (you should see search results)

## Step 3: Test PDF Detection

1. Click the extension icon in the Chrome toolbar (it may show a default icon)
2. In the popup, click the **"Test (Find PDFs)"** button
3. Watch the log area - it should show:
   - Number of news links found
   - Number of pages detected
   - Whether PDFs were found

**Expected Result**: You should see something like:
```
[time] Running test...
[time] Found X news links, Y pages
[time] ✅ SUCCESS: Found PDF! [PDF URL]
```

## Step 4: Test PDF Download

1. In the extension popup, make sure "Auto-download PDFs" is checked
2. Click **"Start Extraction"**
3. Watch the progress bar and log
4. Check your Chrome downloads folder (usually `~/Downloads`)

**Expected Result**: 
- Progress bar should fill up
- Log should show pages being processed
- PDFs should appear in your downloads folder

## Step 5: Verify Download

1. Open your Downloads folder
2. Look for PDF files with names related to EGX news
3. Open one to verify it's a valid PDF

## Troubleshooting

### Extension icon not showing?
- Check if extension is enabled in `chrome://extensions/`
- Try pinning it to the toolbar
- Reload the extension if needed

### "Test" button doesn't work?
- Open browser console (F12)
- Check for any error messages
- Make sure you're on an EGX website page

### No PDFs found?
- Some news items may not have PDFs (this is normal)
- Try clicking on a news item manually to verify it has a PDF
- Check browser console for detailed logs

### Downloads not working?
- Check Chrome download permissions
- Make sure pop-ups aren't blocked for egx.com.eg
- Check Chrome's download settings

## Quick Console Test

You can also test directly in the browser console:

1. Open browser console (F12 → Console tab)
2. Copy and paste the code from `test-extraction.js`
3. Press Enter
4. It will test the extraction logic and show results

## Expected Test Results

✅ **Success indicators:**
- News links found: 10-50+ links
- Pages detected: 1 or more
- PDFs found: At least 1 PDF
- Download initiated: PDF appears in downloads

⚠️ **If no PDFs found:**
- This could mean the tested news items don't have PDFs
- Try testing multiple news items
- Some PDFs might be behind JavaScript (extension handles this)

The extension is ready to test! Follow these steps and let me know what results you get.



