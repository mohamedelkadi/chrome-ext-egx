# Testing Guide

## Manual Testing Steps

1. **Load the Extension**
   - Open Chrome and go to `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `chrome_ext_egx` folder

2. **Navigate to EGX News Search Page**
   - Go to: https://www.egx.com.eg/en/NewsSearch.aspx?com=&word=&from=28/09/2025&to=28/12/2025&isin=&sec_id=20
   - Wait for the page to fully load

3. **Test the Extension**
   - Click the extension icon in the toolbar
   - Click the "Test (Find PDFs)" button
   - Check the log for results
   - If PDFs are found, you should see a success message

4. **Full Extraction Test**
   - Click "Start Extraction"
   - Watch the progress bar
   - Check the log for detailed information
   - PDFs should download to your default download folder

## Browser Console Testing

You can also test directly in the browser console:

1. **Open Browser Console**
   - Press F12 or right-click → Inspect → Console tab

2. **Paste Test Code**
   - Copy the contents of `test-extraction.js`
   - Paste into console and press Enter
   - This will test news link extraction and PDF finding

## Expected Results

- **News Links**: Should find multiple news item links (typically 10-20 per page)
- **Pagination**: Should detect total number of pages
- **PDFs**: Should find PDF links in news detail pages

## Troubleshooting

### No news links found?
- Check if the page structure matches expected selectors
- Open browser console and run: `document.querySelectorAll('a[href*="News"]')`
- Verify the page has loaded completely

### No PDFs found?
- Some news items may not have PDFs
- Check a news detail page manually to see if PDFs exist
- PDFs might be behind JavaScript or in iframes

### Pagination not detected?
- The extension will still work on a single page
- Try manually navigating to page 2 to see the pagination structure

## Verifying PDF Download

1. After extraction starts, check your Chrome downloads
2. PDFs should appear in your default download folder
3. File names should be descriptive (from the URL)



