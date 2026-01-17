# OAuth2 Setup Using gcloud CLI

Yes! You can set up OAuth2 credentials using gcloud CLI, though there are some limitations.

## Quick Setup (Recommended)

### Option 1: Automated Script

```bash
# Make script executable
chmod +x setup-oauth-cli.sh

# Run the script
./setup-oauth-cli.sh
```

The script will:
- Check/install gcloud CLI
- Create/select Google Cloud project
- Enable Google Drive API
- Guide you through OAuth client creation
- Update manifest.json automatically

### Option 2: Python Script (More Reliable)

```bash
# Make script executable
chmod +x setup-oauth-python.py

# Run the script
python3 setup-oauth-python.py
```

## Manual CLI Setup

### 1. Install and Login

```bash
# Install gcloud (if not installed)
# macOS:
brew install google-cloud-sdk

# Or download from: https://cloud.google.com/sdk/docs/install

# Login
gcloud auth login
```

### 2. Create/Select Project

```bash
# Create new project
gcloud projects create egx-pdf-downloader --name="EGX PDF Downloader"

# Or use existing project
gcloud config set project YOUR_PROJECT_ID
```

### 3. Enable Google Drive API

```bash
gcloud services enable drive.googleapis.com
```

### 4. Create OAuth Client

**Note:** gcloud CLI doesn't have a direct command to create OAuth clients for Chrome extensions. You have two options:

#### Option A: Use Google Cloud Console (Easiest)

```bash
# Open the credentials page
open "https://console.cloud.google.com/apis/credentials?project=$(gcloud config get-value project)"
```

Then:
1. Click "+ CREATE CREDENTIALS" → "OAuth client ID"
2. Application type: "Chrome App"
3. Copy the Client ID

#### Option B: Use REST API (Advanced)

```bash
# Get access token
ACCESS_TOKEN=$(gcloud auth print-access-token)

# Get project number
PROJECT_NUMBER=$(gcloud projects describe $(gcloud config get-value project) --format="value(projectNumber)")

# Create OAuth client via API
curl -X POST \
  "https://apigee.googleapis.com/v1/organizations/$(gcloud config get-value project)/oauth2/clients" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "EGX PDF Downloader Extension",
    "type": "CHROME_APP"
  }'
```

**Note:** The API method may not work for all project types. Option A is more reliable.

### 5. Update manifest.json

After getting the Client ID, update `manifest.json`:

```json
{
  "oauth2": {
    "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
    "scopes": [
      "https://www.googleapis.com/auth/drive.file"
    ]
  }
}
```

### 6. Configure OAuth Consent Screen (via CLI)

```bash
# Set OAuth consent screen (requires API)
gcloud alpha iap oauth-clients create \
  --display_name="EGX PDF Downloader" \
  --support_email="your-email@example.com"

# Add test users
gcloud alpha iap oauth-clients add-test-users \
  --test-users="your-email@example.com"
```

**Note:** The `gcloud alpha iap` commands may not be available in all regions. You might need to configure the consent screen via Console.

## One-Liner Setup (After Manual OAuth Client Creation)

If you already have the Client ID:

```bash
# Update manifest.json with your Client ID
CLIENT_ID="your-client-id.apps.googleusercontent.com"
sed -i '' "s/YOUR_CLIENT_ID_HERE/$CLIENT_ID/" manifest.json
```

## Verification

After setup, verify:

```bash
# Check if API is enabled
gcloud services list --enabled | grep drive

# Check project
gcloud config get-value project
```

## Troubleshooting

### "Command not found: gcloud"
- Install gcloud CLI: https://cloud.google.com/sdk/docs/install

### "Permission denied"
- Run `gcloud auth login` to authenticate

### "API not enabled"
- Run: `gcloud services enable drive.googleapis.com`

### "OAuth client creation failed"
- Use Google Cloud Console instead (more reliable)
- Or check if you have proper permissions in the project

## Recommended Approach

For Chrome extensions, the **easiest and most reliable** approach is:

1. Use gcloud CLI for project setup and API enabling
2. Use Google Cloud Console for OAuth client creation (it's just one click)
3. Use CLI script to update manifest.json automatically

This combines the best of both worlds!


