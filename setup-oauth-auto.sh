#!/bin/bash
# Automated OAuth2 setup - uses existing project or creates one

set -e

echo "🔧 Automated OAuth2 Setup for Google Drive"
echo ""

# Get current project or create one
CURRENT_PROJECT=$(gcloud config get-value project 2>/dev/null || echo "")

if [ -z "$CURRENT_PROJECT" ]; then
    echo "No project set. Creating new project..."
    PROJECT_ID="egx-pdf-downloader-$(date +%s | tail -c 6)"
    gcloud projects create "$PROJECT_ID" --name="EGX PDF Downloader" || {
        echo "Project may already exist or creation failed. Using existing project..."
        PROJECT_ID=$(gcloud projects list --format="value(projectId)" --limit=1)
    }
    gcloud config set project "$PROJECT_ID"
    echo "✅ Using project: $PROJECT_ID"
else
    PROJECT_ID="$CURRENT_PROJECT"
    echo "✅ Using existing project: $PROJECT_ID"
fi

# Enable Google Drive API
echo ""
echo "🔌 Enabling Google Drive API..."
gcloud services enable drive.googleapis.com --project="$PROJECT_ID" 2>&1 | grep -v "already enabled" || true
echo "✅ Google Drive API enabled"

# Get user email
USER_EMAIL=$(gcloud auth list --filter=status:ACTIVE --format="value(account)" | head -1)
echo ""
echo "📧 Using account: $USER_EMAIL"

echo ""
echo "📋 Next Steps:"
echo "1. Create OAuth2 Client ID in Google Cloud Console:"
echo "   https://console.cloud.google.com/apis/credentials?project=$PROJECT_ID"
echo ""
echo "2. Click '+ CREATE CREDENTIALS' → 'OAuth client ID'"
echo "3. Application type: 'Chrome App'"
echo "4. Name: 'EGX PDF Downloader Extension'"
echo "5. Copy the Client ID"
echo ""
read -p "Enter the OAuth Client ID: " CLIENT_ID

if [ -z "$CLIENT_ID" ]; then
    echo "❌ Client ID is required. Exiting."
    exit 1
fi

# Update manifest.json
echo ""
echo "📝 Updating manifest.json..."

if [ -f "manifest.json" ]; then
    # Check if oauth2 section exists
    if grep -q '"oauth2"' manifest.json; then
        # Replace existing client_id
        if [[ "$OSTYPE" == "darwin"* ]]; then
            sed -i '' "s|\"client_id\": \".*\.apps\.googleusercontent\.com\"|\"client_id\": \"$CLIENT_ID\"|" manifest.json
        else
            sed -i "s|\"client_id\": \".*\.apps\.googleusercontent\.com\"|\"client_id\": \"$CLIENT_ID\"|" manifest.json
        fi
        echo "✅ Updated existing OAuth2 client_id in manifest.json"
    else
        echo "⚠️  OAuth2 section not found in manifest.json"
        echo "Please add it manually or the script will add it..."
        # Add oauth2 section before icons
        if [[ "$OSTYPE" == "darwin"* ]]; then
            sed -i '' "/\"icons\": {/i\\
  \"oauth2\": {\\
    \"client_id\": \"$CLIENT_ID\",\\
    \"scopes\": [\\
      \"https://www.googleapis.com/auth/drive.file\"\\
    ]\\
  },\\
" manifest.json
        else
            sed -i "/\"icons\": {/i\\  \"oauth2\": {\\n    \"client_id\": \"$CLIENT_ID\",\\n    \"scopes\": [\\n      \"https://www.googleapis.com/auth/drive.file\"\\n    ]\\n  }," manifest.json
        fi
        echo "✅ Added OAuth2 section to manifest.json"
    fi
else
    echo "❌ manifest.json not found!"
    exit 1
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "1. Reload your Chrome extension (chrome://extensions/)"
echo "2. Try 'Authenticate with Google' again"
echo ""


