#!/bin/bash
# Simple script to create Drive folder using gcloud and curl

SERVICE_ACCOUNT_EMAIL="egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com"
FOLDER_NAME="EGX PDFs"

echo "🚀 Creating Google Drive folder..."
echo "   Folder name: $FOLDER_NAME"
echo "   Service account: $SERVICE_ACCOUNT_EMAIL"
echo ""

# Get access token
echo "📝 Getting access token..."
TOKEN=$(gcloud auth print-access-token 2>/dev/null)

if [ -z "$TOKEN" ]; then
    echo "❌ Error: Could not get access token. Please run: gcloud auth login"
    exit 1
fi

# Create folder
echo "📁 Creating folder..."
FOLDER_RESPONSE=$(curl -s -X POST \
  "https://www.googleapis.com/drive/v3/files" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"name\": \"$FOLDER_NAME\",
    \"mimeType\": \"application/vnd.google-apps.folder\"
  }")

# Check if folder was created
FOLDER_ID=$(echo "$FOLDER_RESPONSE" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)

if [ -z "$FOLDER_ID" ]; then
    echo "❌ Error creating folder:"
    echo "$FOLDER_RESPONSE" | python3 -m json.tool 2>/dev/null || echo "$FOLDER_RESPONSE"
    exit 1
fi

echo "✅ Folder created!"
echo "   Folder ID: $FOLDER_ID"
echo "   URL: https://drive.google.com/drive/folders/$FOLDER_ID"
echo ""

# Share with service account
echo "🔗 Sharing folder with service account..."
SHARE_RESPONSE=$(curl -s -X POST \
  "https://www.googleapis.com/drive/v3/files/$FOLDER_ID/permissions" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"type\": \"user\",
    \"role\": \"writer\",
    \"emailAddress\": \"$SERVICE_ACCOUNT_EMAIL\"
  }")

if echo "$SHARE_RESPONSE" | grep -q '"id"'; then
    echo "✅ Folder shared with service account!"
else
    echo "⚠️  Warning: Could not share folder (might already be shared):"
    echo "$SHARE_RESPONSE" | python3 -m json.tool 2>/dev/null || echo "$SHARE_RESPONSE"
fi

echo ""
echo "=" | awk '{for(i=0;i<60;i++)printf "=";print ""}'
echo "✅ Setup complete!"
echo "=" | awk '{for(i=0;i<60;i++)printf "=";print ""}'
echo "Folder ID: $FOLDER_ID"
echo "Folder URL: https://drive.google.com/drive/folders/$FOLDER_ID"
echo ""
echo "📋 Update your extension configuration with:"
echo "   driveFolderId: $FOLDER_ID"
echo ""

