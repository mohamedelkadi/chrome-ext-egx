# EGX PDF Management API Documentation

## Table of Contents
1. [Overview](#overview)
2. [Authentication](#authentication)
3. [Endpoints](#endpoints)
   - [Get News Type Mappings](#get-news-type-mappings)
   - [List EGX PDFs](#list-egx-pdfs)
   - [Create EGX PDF](#create-egx-pdf)
   - [Update EGX PDF](#update-egx-pdf)
4. [Examples](#examples)
5. [Response Schemas](#response-schemas)

---

## Overview

The EGX PDF Management API allows you to manage and track PDF URLs from the Egyptian Exchange (EGX) for scraping purposes. You can create, update, filter, and retrieve PDF records with pagination support.

**Base URL**: `http://localhost:8888` (or your configured host/port)

**Important Note**: The database column `news_sector_id` actually represents the news type code. This is confusing naming but kept for backward compatibility.

---

## Authentication

All endpoints (except `/health`) require **HTTP Basic Authentication**.

**Credentials** (from config.yaml):
- Username: `$t0ck@stic_@dmin`
- Password: `4fsE?9_qw%7t5DF`

**Example**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' http://localhost:8888/endpoint
```

---

## Endpoints

### Get News Type Mappings

Retrieves all available EGX news type mappings.

**Endpoint**: `GET /egx-news-types`

**Authentication**: Required

**Query Parameters**: None

**Response**: Array of news type objects

**Example Request**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  http://localhost:8888/egx-news-types
```

**Example Response**:
```json
[
  {
    "news_type_code": "4",
    "news_type_en_name": "Corporate Actions"
  },
  {
    "news_type_code": "9",
    "news_type_en_name": "EGX News"
  },
  {
    "news_type_code": "1",
    "news_type_en_name": "Economy"
  }
  // ... 13 more types
]
```

**Available News Types**:
| Code | Name |
|------|------|
| 1 | Economy |
| 2 | Media Releases |
| 3 | General |
| 4 | Corporate Actions |
| 5 | General Assemblies |
| 6 | Financial Results |
| 7 | Insider Trading Executions/Treasury Stocks |
| 8 | Trading Notices |
| 9 | EGX News |
| 10 | Members News |
| 11 | Listing Announcements |
| 12 | Listing Committee Decisions |
| 13 | Listing/Delisting Requests |
| 14 | Events Calendar |
| 15 | Finanical Statements |
| 16 | Shareholding Structure |

---

### List EGX PDFs

Retrieves a paginated list of EGX PDF records with optional filtering.

**Endpoint**: `GET /egx-pdfs`

**Authentication**: Required

**Query Parameters**:

| Parameter | Type | Required | Description | Valid Values |
|-----------|------|----------|-------------|--------------|
| `status` | string | No | Filter by scraping status | `pending`, `completed`, `failed` |
| `news_sector_id` | integer | No | Filter by news type (use codes from news type mappings) | 1-16 |
| `page` | integer | No | Page number (default: 1) | >= 1 |
| `page_size` | integer | No | Items per page (default: 20) | 1-100 |

**Example Requests**:

1. **Get all PDFs (paginated)**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  'http://localhost:8888/egx-pdfs?page=1&page_size=20'
```

2. **Filter by news type (Corporate Actions)**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  'http://localhost:8888/egx-pdfs?news_sector_id=4&page_size=10'
```

3. **Filter by status**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  'http://localhost:8888/egx-pdfs?status=pending&page_size=50'
```

4. **Combined filtering (status + news type)**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  'http://localhost:8888/egx-pdfs?status=pending&news_sector_id=4&page=1&page_size=25'
```

**Example Response**:
```json
{
  "items": [
    {
      "id": 138249,
      "pdf_url": "http://www.egx.com.eg/downloads/Bulletins/276391_1.pdf",
      "status": "pending",
      "scrapped_pdf_file_url": null,
      "news_sector_id": 4,
      "created_at": "2026-01-24T18:20:32.389541Z",
      "updated_at": "2026-01-24T18:20:32.389541Z"
    }
  ],
  "total": 1575,
  "page": 1,
  "page_size": 10,
  "total_pages": 158
}
```

---

### Create EGX PDF

Creates a new EGX PDF record for scraping.

**Endpoint**: `POST /egx-pdfs`

**Authentication**: Required

**Request Body**:
```json
{
  "pdf_url": "http://www.egx.com.eg/downloads/Bulletins/123456_1.pdf"
}
```

**Example Request**:
```bash
curl -X POST \
  -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  -H "Content-Type: application/json" \
  -d '{"pdf_url":"http://www.egx.com.eg/downloads/Bulletins/123456_1.pdf"}' \
  http://localhost:8888/egx-pdfs
```

**Success Response** (HTTP 201):
```json
{
  "id": 138500,
  "pdf_url": "http://www.egx.com.eg/downloads/Bulletins/123456_1.pdf",
  "status": "pending",
  "scrapped_pdf_file_url": null,
  "news_sector_id": null,
  "created_at": "2026-01-25T16:30:00.000000Z",
  "updated_at": "2026-01-25T16:30:00.000000Z"
}
```

**Error Response** (HTTP 400 - Duplicate URL):
```json
{
  "detail": "URL already exists: http://www.egx.com.eg/downloads/Bulletins/123456_1.pdf"
}
```

---

### Update EGX PDF

Updates the status and/or scrapped file URL of an existing EGX PDF record.

**Endpoint**: `PUT /egx-pdfs/{record_id}`

**Authentication**: Required

**Path Parameters**:
- `record_id` (integer): The ID of the PDF record to update

**Request Body** (all fields optional):
```json
{
  "status": "completed",
  "scrapped_pdf_file_url": "https://drive.google.com/file/d/abc123/view"
}
```

**Example Requests**:

1. **Update status only**:
```bash
curl -X PUT \
  -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  -H "Content-Type: application/json" \
  -d '{"status":"completed"}' \
  http://localhost:8888/egx-pdfs/138249
```

2. **Update file URL only**:
```bash
curl -X PUT \
  -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  -H "Content-Type: application/json" \
  -d '{"scrapped_pdf_file_url":"https://drive.google.com/file/d/abc123/view"}' \
  http://localhost:8888/egx-pdfs/138249
```

3. **Update both**:
```bash
curl -X PUT \
  -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  -H "Content-Type: application/json" \
  -d '{"status":"completed","scrapped_pdf_file_url":"https://drive.google.com/file/d/abc123/view"}' \
  http://localhost:8888/egx-pdfs/138249
```

**Success Response** (HTTP 200):
```json
{
  "id": 138249,
  "pdf_url": "http://www.egx.com.eg/downloads/Bulletins/276391_1.pdf",
  "status": "completed",
  "scrapped_pdf_file_url": "https://drive.google.com/file/d/abc123/view",
  "news_sector_id": 4,
  "created_at": "2026-01-24T18:20:32.389541Z",
  "updated_at": "2026-01-25T16:35:00.000000Z"
}
```

**Error Response** (HTTP 404):
```json
{
  "detail": "EGX PDF record with id 999999 not found"
}
```

---

## Examples

### Example Workflow: Complete PDF Scraping Process

1. **Check available news types**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  http://localhost:8888/egx-news-types | python3 -m json.tool
```

2. **Get pending Corporate Actions PDFs**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  'http://localhost:8888/egx-pdfs?status=pending&news_sector_id=4&page_size=10' \
  | python3 -m json.tool
```

3. **Create a new PDF record**:
```bash
curl -X POST \
  -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  -H "Content-Type: application/json" \
  -d '{"pdf_url":"http://www.egx.com.eg/downloads/Bulletins/332164_1.pdf"}' \
  http://localhost:8888/egx-pdfs | python3 -m json.tool
```

4. **Update PDF after scraping**:
```bash
curl -X PUT \
  -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  -H "Content-Type: application/json" \
  -d '{
    "status": "completed",
    "scrapped_pdf_file_url": "https://drive.google.com/file/d/ABC123XYZ/view"
  }' \
  http://localhost:8888/egx-pdfs/138500 | python3 -m json.tool
```

5. **Verify completed PDFs**:
```bash
curl -u '$t0ck@stic_@dmin:4fsE?9_qw%7t5DF' \
  'http://localhost:8888/egx-pdfs?status=completed&page_size=5' \
  | python3 -m json.tool
```

---

## Response Schemas

### NewsTypeMapping
```typescript
{
  news_type_code: string;      // e.g., "4"
  news_type_en_name: string;   // e.g., "Corporate Actions"
}
```

### EGXPDFResponse
```typescript
{
  id: number;                           // Unique identifier
  pdf_url: string;                      // Source PDF URL
  status: "pending" | "completed" | "failed";  // Scraping status
  scrapped_pdf_file_url: string | null; // Google Drive URL (after scraping)
  news_sector_id: number | null;        // News type code (1-16)
  created_at: string;                   // ISO 8601 timestamp
  updated_at: string;                   // ISO 8601 timestamp
}
```

### EGXPDFListResponse
```typescript
{
  items: EGXPDFResponse[];    // Array of PDF records
  total: number;              // Total matching records
  page: number;               // Current page number
  page_size: number;          // Items per page
  total_pages: number;        // Total number of pages
}
```

---

## Tips & Best Practices

1. **Pagination**: Always use pagination for large datasets. Max page_size is 100.

2. **Filtering**: Combine filters to narrow down results:
   - Filter by news type to focus on specific categories
   - Filter by status to track scraping progress

3. **Error Handling**: Check HTTP status codes:
   - 200: Success
   - 201: Created
   - 400: Bad request (e.g., duplicate URL)
   - 401: Unauthorized (check credentials)
   - 404: Not found
   - 500: Server error

4. **URL Encoding**: Remember to URL-encode query parameters if needed.

5. **News Type Mapping**: Always reference `/egx-news-types` for the current list of news types and their codes.

---

## Additional Endpoints

### Health Check
Check if the API is running (no authentication required):

```bash
curl http://localhost:8888/health
```

**Response**:
```json
{
  "status": "healthy",
  "timestamp": "2026-01-25T16:30:00.000000"
}
```

---

## Support

For issues or questions, refer to the main API documentation or contact the development team.
