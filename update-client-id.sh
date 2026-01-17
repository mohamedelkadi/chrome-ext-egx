#!/bin/bash
# Quick script to update Client ID in manifest.json

if [ -z "$1" ]; then
    echo "Usage: ./update-client-id.sh YOUR_CLIENT_ID.apps.googleusercontent.com"
    exit 1
fi

CLIENT_ID="$1"

if [ -f "manifest.json" ]; then
    if [[ "$OSTYPE" == "darwin"* ]]; then
        sed -i '' "s|\"client_id\": \".*\.apps\.googleusercontent\.com\"|\"client_id\": \"$CLIENT_ID\"|" manifest.json
    else
        sed -i "s|\"client_id\": \".*\.apps\.googleusercontent\.com\"|\"client_id\": \"$CLIENT_ID\"|" manifest.json
    fi
    echo "✅ Updated manifest.json with Client ID: $CLIENT_ID"
    echo ""
    echo "Next: Reload extension in chrome://extensions/"
else
    echo "❌ manifest.json not found!"
    exit 1
fi


