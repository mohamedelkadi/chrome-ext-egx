#!/usr/bin/env python3
"""
Download PDFs from EGX with anti-bot protection bypass
Uses requests with session management and realistic headers
"""

import requests
import time
import random
import os
from urllib.parse import urlparse

# PDF URLs to download
PDF_URLS = [
    "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf",
    "https://www.egx.com.eg/downloads/Bulletins/328653_1.pdf",
    "https://www.egx.com.eg/downloads/Bulletins/332706_1.pdf",
    "https://www.egx.com.eg/downloads/Bulletins/332707_1.pdf",
    "https://www.egx.com.eg/downloads/Bulletins/332710_1.pdf"
]

# Create output directory
os.makedirs('egx_pdfs', exist_ok=True)

# Create a session to maintain cookies
session = requests.Session()

# Set realistic headers
session.headers.update({
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/pdf,application/octet-stream,*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Connection': 'keep-alive',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Upgrade-Insecure-Requests': '1'
})

def download_pdf(url, session):
    """Download a single PDF with anti-bot measures"""
    filename = os.path.basename(urlparse(url).path)
    output_path = os.path.join('egx_pdfs', filename)
    
    print(f"📥 Downloading: {filename}")
    
    try:
        # First, visit the main page to establish session/cookies
        print(f"   Establishing session...")
        session.get('https://www.egx.com.eg/en/NewsSearch.aspx', timeout=30)
        time.sleep(1 + random.random())
        
        # Now download the PDF with proper referer
        session.headers.update({
            'Referer': 'https://www.egx.com.eg/en/NewsSearch.aspx'
        })
        
        response = session.get(url, timeout=60, stream=True)
        
        if response.status_code == 200:
            # Check if it's actually a PDF
            content_type = response.headers.get('Content-Type', '')
            if 'pdf' in content_type.lower() or 'octet-stream' in content_type:
                # Save the file
                with open(output_path, 'wb') as f:
                    for chunk in response.iter_content(chunk_size=8192):
                        if chunk:
                            f.write(chunk)
                
                file_size = os.path.getsize(output_path)
                print(f"✅ Success: {filename} ({file_size:,} bytes)")
                return True
            else:
                print(f"❌ Failed: {filename} - Not a PDF (Content-Type: {content_type})")
                if len(response.content) < 1000:
                    print(f"   Response: {response.content[:500]}")
                return False
        else:
            print(f"❌ Failed: {filename} - HTTP {response.status_code}")
            print(f"   Response: {response.text[:200]}")
            return False
            
    except requests.exceptions.RequestException as e:
        print(f"❌ Error: {filename} - {str(e)}")
        return False

def main():
    print("🚀 Starting PDF download with anti-bot protection bypass")
    print(f"📄 Total PDFs: {len(PDF_URLS)}\n")
    
    successful = 0
    failed = 0
    
    for i, url in enumerate(PDF_URLS, 1):
        print(f"\n[{i}/{len(PDF_URLS)}] Processing: {url}")
        
        if download_pdf(url, session):
            successful += 1
        else:
            failed += 1
        
        # Random delay between downloads (3-6 seconds)
        if i < len(PDF_URLS):
            delay = 3 + random.random() * 3
            print(f"⏳ Waiting {delay:.1f}s before next download...")
            time.sleep(delay)
    
    print(f"\n{'='*50}")
    print(f"📊 Download Summary:")
    print(f"   ✅ Successful: {successful}/{len(PDF_URLS)}")
    print(f"   ❌ Failed: {failed}/{len(PDF_URLS)}")
    print(f"   📁 Files saved to: egx_pdfs/")
    print(f"{'='*50}")
    
    # List downloaded files
    if successful > 0:
        print("\n📁 Downloaded files:")
        for file in os.listdir('egx_pdfs'):
            file_path = os.path.join('egx_pdfs', file)
            size = os.path.getsize(file_path)
            print(f"   - {file} ({size:,} bytes)")

if __name__ == '__main__':
    main()


