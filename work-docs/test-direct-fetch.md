# Direct Fetch Test Results

## URL Tested
`https://www.egx.com.eg/downloads/Bulletins/318171_1.pdf`

## Test Results

### Curl Test
```
> GET /downloads/Bulletins/318171_1.pdf HTTP/1.1
> Host: www.egx.com.eg
> User-Agent: Mozilla/5.0...
> Referer: https://www.egx.com.eg/

* Recv failure: Connection reset by peer
* LibreSSL SSL_read: Connection reset by peer, errno 54
curl: (56) Recv failure: Connection reset by peer
```

**Result:** ❌ Connection reset immediately after request sent

### What This Means

1. **TLS Handshake:** ✅ Successful
   - Server certificate verified
   - TLS 1.2 connection established
   - SSL connection OK

2. **HTTP Request:** ✅ Sent
   - Request headers sent successfully
   - GET request transmitted

3. **Response:** ❌ **Connection Reset**
   - Server **immediately closes connection** before sending response
   - No HTTP status code received
   - No headers received
   - No body received

## Analysis

The server is:
- ✅ Accepting TLS connections
- ✅ Receiving HTTP requests
- ❌ **Actively resetting connection** before responding

This indicates:
- **Server-side bot detection** (not client-side)
- **TSPD protection** analyzing the request
- **IP/session fingerprinting** - detecting automation
- **No response sent** - connection closed at TCP level

## Why Direct Fetch Fails

Even with:
- ✅ Proper User-Agent
- ✅ Proper Referer header
- ✅ TLS connection established
- ✅ Valid SSL certificate

The server **still resets the connection** because:
1. Missing browser fingerprint (no JavaScript execution)
2. Missing browser cookies/session
3. Missing TSPD validation tokens
4. Detected as non-browser tool (curl signature)

## Conclusion

**Direct fetch from command line = BLOCKED**

The PDF URLs require:
- ✅ Real browser session
- ✅ TSPD validation tokens
- ✅ Proper browser fingerprint
- ✅ Valid session cookies

**Only manual browser download will work.**


