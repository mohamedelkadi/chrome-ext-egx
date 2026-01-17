#!/bin/bash
# Download PDFs using wget with aggressive anti-bot headers

echo "🚀 Downloading PDFs using wget..."

# Create output directory
mkdir -p egx_pdfs

# URLs to download
urls=(
  "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/328653_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/332706_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/332707_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/332710_1.pdf"
)

# Download with wget
for url in "${urls[@]}"; do
  filename=$(basename "$url")
  echo "📥 Downloading: $filename"
  
  wget \
    --user-agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
    --header="Accept: application/pdf,*/*" \
    --header="Accept-Language: en-US,en;q=0.9" \
    --header="Referer: https://www.egx.com.eg/en/NewsSearch.aspx" \
    --header="Connection: keep-alive" \
    --keep-session-cookies \
    --save-cookies=cookies.txt \
    --load-cookies=cookies.txt \
    --no-check-certificate \
    --timeout=60 \
    --tries=3 \
    --waitretry=5 \
    -O "egx_pdfs/$filename" \
    "$url"
  
  if [ $? -eq 0 ] && [ -f "egx_pdfs/$filename" ] && [ -s "egx_pdfs/$filename" ]; then
    echo "✅ Success: $filename"
  else
    echo "❌ Failed: $filename"
  fi
  
  # Random delay (3-6 seconds)
  sleep $((3 + RANDOM % 4))
done

echo ""
echo "✅ Download complete!"
ls -lh egx_pdfs/


