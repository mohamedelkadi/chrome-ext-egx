#!/bin/bash
# Download PDFs using curl with proper headers and cookies

echo "🚀 Downloading PDFs using curl..."

# Array of PDF URLs
urls=(
  "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/328653_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/332706_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/332707_1.pdf"
  "https://www.egx.com.eg/downloads/Bulletins/332710_1.pdf"
)

# Create output directory
mkdir -p egx_pdfs

# Function to download with curl
download_pdf() {
  local url=$1
  local filename=$(basename "$url")
  local output_path="egx_pdfs/$filename"
  
  echo "📥 Downloading: $filename"
  
  # Use curl with various anti-detection headers
  curl -L \
    -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" \
    -H "Accept: application/pdf,application/octet-stream,*/*;q=0.9" \
    -H "Accept-Language: en-US,en;q=0.9" \
    -H "Accept-Encoding: gzip, deflate, br" \
    -H "Referer: https://www.egx.com.eg/en/NewsSearch.aspx" \
    -H "Origin: https://www.egx.com.eg" \
    -H "Connection: keep-alive" \
    -H "Sec-Fetch-Dest: document" \
    -H "Sec-Fetch-Mode: navigate" \
    -H "Sec-Fetch-Site: same-origin" \
    -H "Upgrade-Insecure-Requests: 1" \
    --compressed \
    --cookie-jar cookies.txt \
    --cookie cookies.txt \
    -o "$output_path" \
    "$url"
  
  if [ $? -eq 0 ] && [ -f "$output_path" ] && [ -s "$output_path" ]; then
    echo "✅ Success: $filename ($(du -h "$output_path" | cut -f1))"
  else
    echo "❌ Failed: $filename"
  fi
  
  # Random delay between downloads (3-6 seconds)
  sleep $((3 + RANDOM % 4))
}

# Download all PDFs
for url in "${urls[@]}"; do
  download_pdf "$url"
done

echo ""
echo "✅ Download complete! Files saved to egx_pdfs/"
ls -lh egx_pdfs/


