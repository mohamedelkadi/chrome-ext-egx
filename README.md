# EGX News PDF Extractor Chrome Extension

A Chrome extension to quickly extract PDFs from all news pages on the Egyptian Exchange (EGX) website.

## Features

- 🔍 Automatically scans through all paginated news pages
- 📄 Extracts PDF links from each news item
- ⬇️ Optionally auto-downloads PDFs
- 📊 Real-time progress tracking
- 🎯 User-friendly popup interface
- ⏸️ Stop/resume functionality

## Installation

1. **Download or clone this repository**
   ```bash
   cd chrome_ext_egx
   ```

2. **Open Chrome Extensions page**
   - Navigate to `chrome://extensions/`
   - Or go to Menu → More Tools → Extensions

3. **Enable Developer Mode**
   - Toggle the "Developer mode" switch in the top right

4. **Load the extension**
   - Click "Load unpacked"
   - Select the `chrome_ext_egx` folder

5. **Add Extension Icons** (Optional but Recommended)
   - Create or download icon files (16x16, 48x48, 128x128 pixels)
   - Place them in the `icons/` folder as `icon16.png`, `icon48.png`, `icon128.png`
   - You can use any image editor or online icon generator
   - **Quick option**: Open `create_icons.html` in your browser to generate simple placeholder icons
   - The extension will work without icons, but Chrome will show a default icon

## Usage

1. **Navigate to EGX News Search Page**
   - Go to: https://www.egx.com.eg/en/NewsSearch.aspx
   - Set your desired date range and filters
   - Make sure you're on the search results page

2. **Open the Extension**
   - Click the extension icon in your Chrome toolbar
   - The popup will appear

3. **Configure Options**
   - ✅ **Auto-download PDFs**: Automatically download PDFs as they're found
   - ✅ **Open pages in background tabs**: Opens news pages in background tabs for faster processing (recommended)

4. **Start Extraction**
   - Click "Start Extraction"
   - The extension will:
     - Detect total number of pages
     - Process each page sequentially
     - Extract news item links
     - Visit each news page and find PDFs
     - Download PDFs (if auto-download is enabled)

5. **Monitor Progress**
   - Watch the progress bar
   - Check the log for detailed information
   - View statistics: Pages processed, PDFs found, PDFs downloaded

6. **Stop if Needed**
   - Click "Stop" to halt the extraction at any time

## How It Works

1. **Page Detection**: The extension analyzes the pagination structure to determine total pages
2. **Link Extraction**: Extracts all news item links from the current page
3. **PDF Discovery**: For each news item, searches for PDF links using multiple strategies:
   - Direct PDF links (`<a href="file.pdf">`)
   - Embedded PDFs (`<iframe>`, `<embed>`, `<object>`)
   - Links containing "pdf" in text or URL
4. **Download**: Downloads PDFs to your default download folder

## File Structure

```
chrome_ext_egx/
├── manifest.json          # Extension configuration
├── popup.html            # Extension popup UI
├── popup.js              # Popup logic and UI updates
├── content.js            # Content script for page interaction
├── background.js         # Background service worker
├── icons/                # Extension icons (create these)
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md            # This file
```

## Troubleshooting

### Extension not working?
- Make sure you're on an EGX website page (`egx.com.eg`)
- Check that the extension is enabled in `chrome://extensions/`
- Reload the page after installing the extension

### PDFs not being found?
- The extension uses multiple strategies to find PDFs
- Some PDFs might be behind JavaScript-rendered content
- Try enabling "Open pages in background tabs" option

### Downloads not working?
- Check Chrome's download permissions
- Ensure pop-ups aren't blocked for the EGX website
- Check your default download folder settings

### Pagination not detected?
- The extension tries multiple pagination patterns
- If it only finds 1 page, it will still process that page
- You can manually navigate to different pages and run the extension on each

## Development

To modify the extension:

1. Edit the relevant files
2. Go to `chrome://extensions/`
3. Click the refresh icon on the extension card
4. Reload the EGX page you're testing on

## Notes

- The extension respects the website's structure and tries to be non-intrusive
- Processing time depends on the number of pages and news items
- Large extractions may take several minutes
- PDFs are saved to your default Chrome download folder

## License

This extension is provided as-is for personal use.

