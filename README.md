# EGX News PDF Extractor

A Chrome extension that fetches PDF URLs from an EGX (Egyptian Exchange) API, downloads bulletins from egx.com.eg, and uploads them to Google Drive. It supports batch processing, progress tracking, and automatic API record updates.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Configuration](#configuration)
- [Installation](#installation)
- [Usage](#usage)
- [API Reference](#api-reference)
- [Documentation](#documentation)

---

## Overview

**EGX News PDF Extractor** integrates three systems:

1. **Backend API** – Supplies PDF URLs and record IDs (status: pending/completed/failed).
2. **EGX website** – Serves PDF bulletins; the extension opens tabs and captures PDF content (via data URLs) to preserve session/cookies.
3. **Google Drive** – Destination for uploaded PDFs; uses a Google Cloud **service account** and a **Shared Drive** folder.

Features:

- Fetch PDF lists from your API with filters (status, news type, Reuters code).
- Batch open PDFs in background tabs with configurable delay (rate limiting).
- Download PDFs using data URLs (avoids CORS and preserves cookies).
- Optional auto-upload to Google Drive after each download.
- Update API records with Drive links and status on successful upload.
- Download Manager UI with pagination, filters, and real-time status.

---

## Architecture

### High-Level Component Diagram

```mermaid
flowchart TB
    subgraph Extension["Chrome Extension"]
        Popup["Popup (popup.html/js)"]
        Options["Options (options.html/js)"]
        DownloadPage["Download Manager (download-page.html/js)"]
        Content["Content Script (content.js)"]
        AutoDownload["Auto-Download (auto-download-tabs.js)"]
        Background["Background Service Worker (background.js)"]
        Config["Config (config.js)"]
        ServiceAuth["Service Account Auth (service-account-auth.js)"]
    end

    subgraph External["External Services"]
        API["EGX API (Backend)"]
        EGX["egx.com.eg (PDF pages)"]
        Drive["Google Drive API"]
    end

    Popup --> Background
    Options --> Background
    Options --> Config
    DownloadPage --> Background
    Content --> Background
    AutoDownload --> Background
    Background --> Config
    Background --> ServiceAuth
    Background --> API
    Background --> Drive
    Content --> EGX
    AutoDownload --> EGX
```

### Data Flow: Fetch → Download → Upload

```mermaid
sequenceDiagram
    participant User
    participant DownloadPage
    participant Background
    participant API
    participant EGX
    participant Drive

    User->>DownloadPage: Fetch PDF URLs
    DownloadPage->>Background: fetchUrlsFromEndpoint
    Background->>API: GET /egx-pdfs?status=pending&...
    API-->>Background: items[], total, next_cursor
    Background-->>DownloadPage: urls, urlsWithIds

    User->>DownloadPage: Process All / Open in tabs
    loop For each URL (batch)
        DownloadPage->>Background: openSingleTab(url)
        Background->>Background: urlMapping.set(tabId, url)
        Background->>EGX: chrome.tabs.create(url)
    end

    Note over EGX: PDF loads; content script runs
    EGX->>Background: downloadPDFToDir(dataUrl, url, filename)
    Background->>Background: downloadTracking, sendDownloadStatusUpdate
    Background->>User: chrome.downloads (egx_pdfs/)

    opt Auto-upload enabled
        Background->>Drive: uploadToDrive (multipart or data URL)
        Drive-->>Background: webViewLink
        Background->>API: PUT /egx-pdfs/{id} status, scrapped_pdf_file_url
    end
```

### Download Manager State and Messaging

```mermaid
flowchart LR
    subgraph UI["Download Manager UI"]
        Fetch["Fetch URLs"]
        Filters["Filters / Pagination"]
        Process["Process All / Pause / Stop"]
        List["PDF List + Status"]
    end

    subgraph BackgroundState["Background State (in-memory)"]
        urlToRecordId["urlToRecordId Map"]
        urlMapping["urlMapping (tabId→url)"]
        downloadTracking["downloadTracking"]
        completedDownloads["completedDownloads"]
        pdfDataUrls["pdfDataUrls"]
    end

    Fetch --> urlToRecordId
    Process --> urlMapping
    downloadTracking --> List
    completedDownloads --> List
    Background --> BackgroundState
```

### File Roles (Conceptual)

```mermaid
flowchart TB
    subgraph EntryPoints["Entry Points"]
        manifest["manifest.json"]
        popup["popup.html + popup.js"]
        options["options.html + options.js"]
        download["download-page.html + download-page.js"]
    end

    subgraph Core["Core Logic"]
        background["background.js"]
        config["config.js"]
        service["service-account-auth.js"]
    end

    subgraph Injected["Injected into EGX"]
        content["content.js (egx.com.eg)"]
        auto["auto-download-tabs.js (.pdf)"]
    end

    manifest --> popup
    manifest --> options
    manifest --> download
    manifest --> background
    manifest --> content
    manifest --> auto
    background --> config
    background --> service
    options --> config
    options --> service
```

---

## Project Structure

| Path | Purpose |
|------|--------|
| `manifest.json` | Extension manifest (MV3): permissions, content scripts, background, options, host permissions. |
| `background.js` | Service worker: API fetch, tab management, download handling, Drive upload, API PATCH, status broadcasts. |
| `config.js` | Default config and `ConfigManager`; reads/writes `chrome.storage.local.egxConfig`. |
| `service-account-auth.js` | Loads service account JSON from storage; builds JWT and exchanges for Google OAuth2 access token. |
| `popup.html` / `popup.js` | Extension popup: single action to open Download Manager tab. |
| `options.html` / `options.js` | Settings UI: API URL, Basic Auth (username:password), Drive folder ID, service account JSON, download/upload options. |
| `download-page.html` / `download-page.js` | Download Manager: fetch list, filters, pagination, “Process All”, per-PDF actions, status updates via messages. |
| `content.js` | Injected on `https://www.egx.com.eg/*`; detection monitoring / extraction helpers (EGX-specific). |
| `auto-download-tabs.js` | Injected on `*egx.com.eg*/*.pdf`; fetches PDF as blob → data URL, sends to background for `downloadPDFToDir`. |
| `icons/` | Extension icons (16, 48, 128). |
| `work-docs/` | Extra docs: setup, OAuth, Drive, troubleshooting. |
| `EGX_API_DOCUMENTATION.md` | API reference for the backend (auth, endpoints, examples). |

---

## Configuration

All configuration is stored in `chrome.storage.local` and edited via **Options** (right-click extension → **Options** or open `options.html` from `chrome://extensions`).

### 1. API Configuration

| Option | Description | Example |
|--------|-------------|--------|
| **API Base URL** | Backend base URL (no trailing slash). | `http://localhost:8001` |
| **API Credentials** | Basic Auth: single string `username:password`. | `$t0ck@stic_@dmin:4fsE?9_qw%7t5DF` |
| **Filter Status** | Optional filter when fetching PDFs. | `pending`, `completed`, or empty for all |

- Use **Test API Connection** to verify the base URL and credentials.
- The extension calls `GET /egx-pdfs` and optionally `GET /egx-news-types`; see [EGX_API_DOCUMENTATION.md](./EGX_API_DOCUMENTATION.md).

### 2. Google Drive Configuration

| Option | Description |
|--------|-------------|
| **Service Account JSON Key** | Full JSON key from Google Cloud (Console → IAM → Service Accounts → Create key). |
| **Drive Folder ID** | Folder where PDFs are uploaded. Can be pasted as ID or full URL (e.g. `https://drive.google.com/drive/folders/...`); ID is extracted automatically. |

Requirements:

- Use a **Shared Drive** (or a folder in a Shared Drive). Service accounts cannot create folders in “My Drive” and need explicit access.
- Share that folder (or the Shared Drive) with the **service account email** (e.g. `egx-chrome-extension@project.iam.gserviceaccount.com`) with **Content Manager** or **Editor**.
- Use **Save Service Account Key**, then **Test Connection** and **Test Folder Access** in Options.

### 3. Download / Upload Behavior

| Option | Description | Default |
|--------|-------------|--------|
| **Auto-upload after download** | Upload each PDF to Drive when download completes. | `true` |
| **Delay between downloads (ms)** | Delay between opening PDF tabs (rate limiting). | `3000` |
| **Upload retry attempts** | Retries for failed Drive uploads. | `3` |
| **Upload retry delay (ms)** | Delay between retries. | `5000` |

---

## Installation

1. **Clone or download** this repository.
2. Open Chrome → **Extensions** → **Manage extensions** → enable **Developer mode**.
3. Click **Load unpacked** and select the project folder (the one containing `manifest.json`).
4. Configure **Options** (API + Drive + download/upload settings) as above.

---

## Usage

1. **Open Download Manager**  
   Click the extension icon → **Open Download Manager** (opens `download-page.html` in a new tab).

2. **Fetch PDF list**  
   Click **Fetch PDF URLs**. The extension calls your API and fills the list (with pagination / “Load more” if the API supports it).

3. **Optional filters**  
   Use status, news type, and Reuters code filters if available, then **Apply**.

4. **Process PDFs**  
   - **Process All**: opens PDFs in batches (configurable batch size), triggers downloads via the PDF content script, and optionally uploads to Drive and updates the API.
   - Or use per-row actions: open in tab, download, upload.

5. **Status**  
   Each row shows status (pending, downloading, downloaded, uploading, uploaded, error). The background script broadcasts status updates; the Download Manager polls for updates periodically.

6. **Settings**  
   Change API URL, credentials, Drive folder, service account, or download/upload options in **Options** anytime.

---

## API Reference

The extension expects a backend that implements:

- `GET /egx-pdfs` – Paginated list of PDF records (e.g. `id`, `pdf_url`, `status`, `news_sector_id`, `scrapped_pdf_file_url`).
- Optional: `GET /egx-news-types` – News type list for filters.
- `PUT /egx-pdfs/{id}` – Update record (e.g. `status: "completed"`, `scrapped_pdf_file_url`).

Authentication: **HTTP Basic Auth** (username:password). Configure the same credentials in Options as a single `username:password` string.

Full endpoint details, request/response shapes, and examples: **[EGX_API_DOCUMENTATION.md](./EGX_API_DOCUMENTATION.md)**.

---

## Documentation

- **[work-docs/DOWNLOAD-MANAGER-README.md](./work-docs/DOWNLOAD-MANAGER-README.md)** – User guide and configuration.
- **[work-docs/SERVICE-ACCOUNT-SETUP.md](./work-docs/SERVICE-ACCOUNT-SETUP.md)** – Google Cloud service account setup.
- **[work-docs/SHARED-DRIVE-SETUP.md](./work-docs/SHARED-DRIVE-SETUP.md)** – Shared Drive and folder sharing.
- **[work-docs/TROUBLESHOOTING.md](./work-docs/TROUBLESHOOTING.md)** – Common issues and fixes.

---

## License

Proprietary / internal use. See repository or project owner for terms.
