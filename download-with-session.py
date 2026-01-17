#!/usr/bin/env python3
"""
Download PDFs from EGX with proper session management
First establishes a session by visiting the main page, then downloads PDFs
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

def create_session():
    """Create a session with realistic browser headers"""
    session = requests.Session()
    
    # Very realistic Chrome headers
    session.headers.update({
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Cache-Control': 'max-age=0'
    })
    
    return session

def establish_session(session):
    """Visit main pages to establish cookies and session"""
    print("🔐 Establishing session with EGX...")
    
    try:
        # Visit main page
        print("   → Visiting main page...")
        response = session.get('https://www.egx.com.eg/', timeout=30)
        print(f"   Main page: HTTP {response.status_code}")
        time.sleep(2 + random.random())
        
        # Visit news search page
        print("   → Visiting news search page...")
        response = session.get('https://www.egx.com.eg/en/NewsSearch.aspx', timeout=30)
        print(f"   News search: HTTP {response.status_code}")
        time.sleep(2 + random.random())
        
        # Check cookies
        cookies = session.cookies.get_dict()
        print(f"   Cookies received: {len(cookies)}")
        for cookie_name in cookies:
            print(f"     - {cookie_name}")
        
        if len(cookies) > 0:
            print("✅ Session established!")
            return True
        else:
            print("⚠️ No cookies received - might still work")
            return True
            
    except Exception as e:
        print(f"❌ Session establishment failed: {e}")
        return False

def download_pdf(url, session, attempt=1):
    """Download a single PDF"""
    filename = os.path.basename(urlparse(url).path)
    output_path = os.path.join('egx_pdfs', filename)
    
    print(f"📥 Downloading: {filename} (Attempt {attempt})")
    
    try:
        # Update referer for this request
        headers = session.headers.copy()
        headers.update({
            'Accept': 'application/pdf,application/octet-stream,*/*;q=0.9',
            'Referer': 'https://www.egx.com.eg/en/NewsSearch.aspx',
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'same-origin'
        })
        
        response = session.get(url, headers=headers, timeout=60, stream=True, allow_redirects=True)
        
        print(f"   Response: HTTP {response.status_code}")
        print(f"   Content-Type: {response.headers.get('Content-Type', 'unknown')}")
        print(f"   Content-Length: {response.headers.get('Content-Length', 'unknown')}")
        
        if response.status_code == 200:
            content_type = response.headers.get('Content-Type', '')
            
            # Save the file regardless of content type (might be misidentified)
            with open(output_path, 'wb') as f:
                for chunk in response.iter_content(chunk_size=8192):
                    if chunk:
                        f.write(chunk)
            
            file_size = os.path.getsize(output_path)
            
            # Check if file is actually a PDF (magic bytes)
            with open(output_path, 'rb') as f:
                magic = f.read(4)
                is_pdf = magic == b'%PDF'
            
            if is_pdf:
                print(f"✅ Success: {filename} ({file_size:,} bytes) - Valid PDF")
                return True
            elif file_size < 10000:
                # Might be an error page
                with open(output_path, 'r', errors='ignore') as f:
                    content = f.read(500)
                print(f"❌ Failed: {filename} - Not a PDF")
                print(f"   Content preview: {content[:200]}")
                return False
            else:
                # Large file, might be PDF without proper magic bytes
                print(f"⚠️ Downloaded: {filename} ({file_size:,} bytes) - Check manually")
                return True
                
        elif response.status_code in [301, 302, 303, 307, 308]:
            print(f"⚠️ Redirect: {response.status_code} → {response.headers.get('Location', 'unknown')}")
            return False
        else:
            print(f"❌ Failed: HTTP {response.status_code}")
            if response.text:
                print(f"   Response: {response.text[:300]}")
            return False
            
    except requests.exceptions.ConnectionError as e:
        if 'Connection reset' in str(e):
            print(f"❌ Connection reset by server (bot protection)")
        else:
            print(f"❌ Connection error: {str(e)}")
        return False
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        return False

def main():
    print("="*60)
    print("🚀 EGX PDF Downloader with Session Management")
    print("="*60)
    print(f"📄 Total PDFs: {len(PDF_URLS)}\n")
    
    # Create session
    session = create_session()
    
    # Establish session first
    if not establish_session(session):
        print("\n⚠️ Warning: Session establishment failed, continuing anyway...")
    
    print(f"\n{'='*60}")
    print("Starting downloads...")
    print(f"{'='*60}\n")
    
    successful = 0
    failed = 0
    results = []
    
    for i, url in enumerate(PDF_URLS, 1):
        print(f"\n[{i}/{len(PDF_URLS)}] {url}")
        
        success = download_pdf(url, session)
        
        if success:
            successful += 1
            results.append(('✅', os.path.basename(url)))
        else:
            failed += 1
            results.append(('❌', os.path.basename(url)))
            
            # Retry once if failed
            if not success:
                print(f"   Retrying in 5 seconds...")
                time.sleep(5)
                success = download_pdf(url, session, attempt=2)
                if success:
                    successful += 1
                    failed -= 1
                    results[-1] = ('✅', os.path.basename(url))
        
        # Delay between downloads (3-6 seconds)
        if i < len(PDF_URLS):
            delay = 3 + random.random() * 3
            print(f"⏳ Waiting {delay:.1f}s...")
            time.sleep(delay)
    
    # Summary
    print(f"\n{'='*60}")
    print("📊 Download Summary:")
    print(f"{'='*60}")
    print(f"✅ Successful: {successful}/{len(PDF_URLS)}")
    print(f"❌ Failed: {failed}/{len(PDF_URLS)}")
    print(f"\nResults:")
    for status, filename in results:
        print(f"  {status} {filename}")
    
    # List files
    if os.path.exists('egx_pdfs') and os.listdir('egx_pdfs'):
        print(f"\n📁 Downloaded files in egx_pdfs/:")
        for file in os.listdir('egx_pdfs'):
            file_path = os.path.join('egx_pdfs', file)
            size = os.path.getsize(file_path)
            print(f"   {file}: {size:,} bytes")
    
    print(f"{'='*60}")

if __name__ == '__main__':
    main()


