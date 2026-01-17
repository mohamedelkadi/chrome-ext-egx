#!/bin/bash
# Setup OAuth2 credentials for Google Drive using gcloud CLI

set -e

echo "🔧 Setting up OAuth2 credentials for Google Drive using gcloud CLI"
echo ""

# Check if gcloud is installed
if ! command -v gcloud &> /dev/null; then
    echo "❌ Error: gcloud CLI is not installed"
    echo "Install it from: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

# Check if logged in
if ! gcloud auth list --filter=status:ACTIVE --format="value(account)" | grep -q .; then
    echo "⚠️  Not logged in to gcloud. Logging in..."
    gcloud auth login
fi

# Get or create project
echo "📁 Project Setup:"
read -p "Enter project ID (or press Enter to create new): " PROJECT_ID

if [ -z "$PROJECT_ID" ]; then
    read -p "Enter project name: " PROJECT_NAME
    PROJECT_ID=$(echo "$PROJECT_NAME" | tr '[:upper:]' '[:lower:]' | tr ' ' '-' | tr -cd '[:alnum:]-')
    echo "Creating project: $PROJECT_ID"
    gcloud projects create "$PROJECT_ID" --name="$PROJECT_NAME" || true
fi

# Set project
gcloud config set project "$PROJECT_ID"
echo "✅ Using project: $PROJECT_ID"
echo ""

# Enable Google Drive API
echo "🔌 Enabling Google Drive API..."
gcloud services enable drive.googleapis.com --project="$PROJECT_ID"
echo "✅ Google Drive API enabled"
echo ""

# Configure OAuth consent screen
echo "📋 OAuth Consent Screen Setup:"
read -p "Enter application name [EGX PDF Downloader]: " APP_NAME
APP_NAME=${APP_NAME:-"EGX PDF Downloader"}

read -p "Enter your email: " USER_EMAIL

echo "Configuring OAuth consent screen..."
gcloud alpha iap oauth-clients create \
    --project="$PROJECT_ID" \
    --display_name="$APP_NAME" \
    --support_email="$USER_EMAIL" \
    --application_home_uri="https://www.example.com" \
    || echo "⚠️  Consent screen may already be configured"

# Add test user
echo "Adding test user: $USER_EMAIL"
gcloud alpha iap oauth-clients add-test-users \
    --project="$PROJECT_ID" \
    --test-users="$USER_EMAIL" \
    || echo "⚠️  Test user may already be added"
echo ""

# Create OAuth2 credentials
echo "🔑 Creating OAuth2 Client ID..."
echo "Note: For Chrome extensions, we need to create via API or Console"
echo ""

# Get extension ID
read -p "Enter your Chrome Extension ID (from chrome://extensions/): " EXTENSION_ID

if [ -z "$EXTENSION_ID" ]; then
    echo "⚠️  Extension ID not provided. You can find it at chrome://extensions/"
    echo "Continuing without extension ID..."
fi

# Create OAuth client using API
echo "Creating OAuth2 client via API..."

# Get access token
ACCESS_TOKEN=$(gcloud auth print-access-token)

# Create OAuth client
RESPONSE=$(curl -s -X POST \
    "https://apigee.googleapis.com/v1/organizations/$PROJECT_ID/oauth2/clients" \
    -H "Authorization: Bearer $ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
        \"name\": \"$APP_NAME Extension\",
        \"type\": \"CHROME_APP\",
        \"redirectUris\": [\"urn:ietf:wg:oauth:2.0:oob\"]
    }" 2>/dev/null || echo "")

if [ -z "$RESPONSE" ]; then
    echo ""
    echo "⚠️  Could not create OAuth client via API (API may not be available)"
    echo ""
    echo "📝 Manual Steps Required:"
    echo "1. Go to: https://console.cloud.google.com/apis/credentials?project=$PROJECT_ID"
    echo "2. Click '+ CREATE CREDENTIALS' → 'OAuth client ID'"
    echo "3. Application type: 'Chrome App'"
    echo "4. Name: '$APP_NAME Extension'"
    echo "5. Copy the Client ID"
    echo ""
    read -p "Enter the Client ID you created: " CLIENT_ID
else
    CLIENT_ID=$(echo "$RESPONSE" | grep -o '"clientId":"[^"]*' | cut -d'"' -f4)
    echo "✅ OAuth2 Client created: $CLIENT_ID"
fi

if [ -z "$CLIENT_ID" ]; then
    echo "❌ Error: Client ID is required"
    exit 1
fi

# Update manifest.json
echo ""
echo "📝 Updating manifest.json..."
MANIFEST_FILE="manifest.json"

if [ -f "$MANIFEST_FILE" ]; then
    # Check if oauth2 section exists
    if grep -q '"oauth2"' "$MANIFEST_FILE"; then
        # Replace existing client_id
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            sed -i '' "s/\"client_id\": \".*\.apps\.googleusercontent\.com\"/\"client_id\": \"$CLIENT_ID\"/" "$MANIFEST_FILE"
        else
            # Linux
            sed -i "s/\"client_id\": \".*\.apps\.googleusercontent\.com\"/\"client_id\": \"$CLIENT_ID\"/" "$MANIFEST_FILE"
        fi
    else
        # Add oauth2 section before icons
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            sed -i '' "/\"icons\": {/i\\
  \"oauth2\": {\\
    \"client_id\": \"$CLIENT_ID\",\\
    \"scopes\": [\\
      \"https://www.googleapis.com/auth/drive.file\"\\
    ]\\
  },\\
" "$MANIFEST_FILE"
        else
            # Linux
            sed -i "/\"icons\": {/i\\  \"oauth2\": {\\n    \"client_id\": \"$CLIENT_ID\",\\n    \"scopes\": [\\n      \"https://www.googleapis.com/auth/drive.file\"\\n    ]\\n  }," "$MANIFEST_FILE"
        fi
    fi
    echo "✅ manifest.json updated with Client ID: $CLIENT_ID"
else
    echo "⚠️  manifest.json not found. Please add manually:"
    echo ""
    echo "  \"oauth2\": {"
    echo "    \"client_id\": \"$CLIENT_ID\","
    echo "    \"scopes\": ["
    echo "      \"https://www.googleapis.com/auth/drive.file\""
    echo "    ]"
    echo "  },"
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "1. Reload your Chrome extension"
echo "2. Try 'Authenticate with Google' again"
echo ""


