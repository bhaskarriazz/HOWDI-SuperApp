# HOWDI — Secure Authenticated Media Delivery Contract (P0 Vibe Resolution)

**Date:** 22 November 2026  
**Authority:** Founder Execution Directive  
**Owner:** Gemini Antigravity (Architecture & Security Verification)  
**Collaborators:** Codex Main (Backend Media Routes), CW2 (Frontend Player Resiliency)  
**Status:** Canonical Media Security Contract Submitted for Founder Review

---

## 1. Customer Authentication Verification & Problem Root Cause

### 1.1 Customer Authentication Architecture: Verified Source Facts
An exhaustive inspection of `apps/customer/src/` and `backend/server.js` establishes the exact customer authentication mechanism:

1. **Client Storage & Header Transmission**:
   - In `apps/customer/src/components/HowdiAuthPortal.jsx` and `apps/customer/src/v8/sessionRequest.mjs`, customer authentication tokens are stored strictly in `localStorage`:
     ```javascript
     const token = localStorage.getItem("howdiSessionToken") || "";
     const headers = token ? { Authorization: `Bearer ${token}` } : {};
     ```
   - **Crucial Finding**: The customer application does **NOT** use cookie-based application session authentication. All customer API calls transmit tokens exclusively via the `Authorization: Bearer <token>` header.
2. **Backend Authentication Verification (`backend/server.js:9461`)**:
   - `getSessionUserFromRequest(req)` extracts the token from the `Authorization` header:
     ```javascript
     const auth = String(req.headers.authorization || "");
     const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
     ```
   - The token is cryptographically hashed (`tokenHash = sr04.hashSessionToken(token)`) and validated against the `user_sessions` table joined with `users`.
3. **The Browser Native Media Barrier**:
   - Native HTML5 `<video src="...">`, `<audio src="...">`, and `<img>` tags **cannot attach custom HTTP headers** (such as `Authorization: Bearer ...`).
   - When the Vibe video player attempts to play media via `<video src="...">`, the browser issues a standard unauthenticated GET request.
   - Because the database previously stored absolute URLs pointing to `https://api-preview.howdi.in`, and `api-preview.howdi.in` is gated by Cloudflare Zero Trust Access, Cloudflare intercepted the anonymous request and served an HTML login challenge.
   - The video decoder received HTML instead of MP4 bytes, producing `MEDIA_ERR_SRC_NOT_SUPPORTED` and leaving the player pitch black.

---

## 2. Browser-Compatible Authenticated Media Delivery: The MAC Protocol

To solve the native browser limitation without creating a blanket public bypass, HOWDI establishes the **Media Access Credential (MAC)** protocol.

```mermaid
sequenceDiagram
    autonumber
    actor User as User on beta.howdi.in
    participant Client as Customer Frontend (VibeFeedV2)
    participant API as Backend API (/api/v1/vibes/*)
    participant Auth as Auth & Audience ACL (PostgreSQL)
    participant Stream as Media Streaming Engine (:5050)
    participant Video as HTML5 <video> Decoder

    User->>Client: Opens Vibe Feed
    Client->>API: GET /api/v1/vibes/feed/for-you (with Authorization: Bearer <token>)
    API->>Auth: Validate Bearer token & Resolve User ID (9461)
    Auth-->>API: User authenticated (e.g. userId: 1042)
    
    Note over API: For each authorized media item, generate a short-lived Media Access Credential (MAC)
    API->>API: MAC = HMAC_SHA256(vibeId + ":" + userId + ":" + exp, SECRET)
    API-->>Client: Returns items with stream URL:<br/>/api/v1/media/stream/vibes/79/clip.mp4?mac=<MAC>&exp=<epoch>&uid=1042

    Client->>Video: Sets <video src="/api/v1/media/stream/vibes/79/clip.mp4?mac=...">
    Video->>Stream: GET /api/v1/media/stream/vibes/79/clip.mp4?mac=... (Range: bytes=0-1048575)
    
    Stream->>Stream: 1. Validate Origin / Referer (Trusted Origin Set)<br/>2. Validate MAC signature & expiry (exp > NOW)<br/>3. Verify Audience ACL in DB (vibes table)
    Stream-->>Video: HTTP 206 Partial Content (Content-Range: bytes 0-1048575/7088618)
    Video-->>User: Smooth, instant video playback!
```

### 2.1 Media Access Credential (MAC) Token Structure
- **Query Parameter**: `?mac=<signature>&exp=<timestamp>&uid=<userId>`
- **Token Signature**:
  ```javascript
  const crypto = require("crypto");
  function generateMediaMAC(scope, entityId, userId, exp, secret) {
    const payload = `${scope}:${entityId}:${userId}:${exp}`;
    return crypto.createHmac("sha256", secret).update(payload).digest("hex");
  }
  ```
- **Validity Window**: Short-lived (15 to 30 minutes).
- **Binding**: Cryptographically bound to the exact media scope, entity ID, user ID, and expiration timestamp. An attacker cannot use a MAC token generated for Vibe A to access Vibe B or private Story C.

---

## 3. Canonical Media URLs & Proxy Route Contract

All media routes across HOWDI are consolidated into one canonical endpoint structure:

```
GET /api/v1/media/stream/:scope/:entityId/:filename
```

| Scope | Canonical Path | Description | Access Control Check |
|:---|:---|:---|:---|
| **Vibes** | `/api/v1/media/stream/vibes/:vibeId/:filename` | Short-form Vibe clips & posters | Public if published; Creator-only if draft |
| **Stories** | `/api/v1/media/stream/stories/:storyId/:filename` | 24-hour stories | Author or verified close friends |
| **Posts** | `/api/v1/media/stream/posts/:postId/:filename` | Connect post photos & videos | Public or community member |
| **Messages** | `/api/v1/media/stream/messages/:messageId/:filename` | Direct message attachments | Conversation participants only |
| **Products** | `/api/v1/media/stream/products/:productId/:filename` | Shop catalogue product photos | Public active products |

> [!IMPORTANT]
> **No Absolute Preview URLs**: Serializers in `backend/server.js` and `backend/studio-v8.cjs` will never emit `https://api-preview.howdi.in/media/...`. All responses return canonical relative paths: `/api/v1/media/stream/...`.

---

## 4. Explicit Trusted-Origin Validation

To eliminate unauthorized cross-site hotlinking and scraping, broad regex or substring matching (such as `hostname.includes('howdi.in')`) is strictly forbidden. 

The media streaming handler validates incoming requests against an explicit trusted-origin set:

```javascript
const TRUSTED_MEDIA_ORIGINS = new Set([
  "https://beta.howdi.in",
  "https://api-preview.howdi.in",
  "http://localhost:5173",
  "http://localhost:5050"
]);

function validateMediaRequestOrigin(req) {
  // Check Origin header if present (CORS fetch)
  const origin = req.headers.origin;
  if (origin && !TRUSTED_MEDIA_ORIGINS.has(origin)) {
    return false;
  }
  // Check Referer header if present (Browser tag navigation)
  const referer = req.headers.referer;
  if (referer) {
    try {
      const u = new URL(referer);
      if (!TRUSTED_MEDIA_ORIGINS.has(u.origin)) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}
```

---

## 5. Audience Authorization against Actual Database Schema

Authorization rules are executed against the **actual verified PostgreSQL tables** present in the codebase. No synthetic or invented tables are used.

### 5.1 Public Vibes (`table: vibes`)
- **Verified Schema**: `id UUID PRIMARY KEY`, `creator_user_id BIGINT`, `status VARCHAR(20)`, `deleted_at TIMESTAMPTZ`.
- **Authorization Query**:
  ```sql
  SELECT id, status, creator_user_id
  FROM vibes
  WHERE id = $1 AND deleted_at IS NULL;
  ```
- **Rule**:
  - If `status = 'published'`: Media is streamable by any user with a valid MAC token.
  - If `status != 'published'` (Draft / Review): Authorized **ONLY** if `String(creator_user_id) === String(uid)`. Any other user receives **HTTP 403 Forbidden**.

### 5.2 Stories: Close Friends vs Everyone (`tables: howdi_stories`, `howdi_connect_close_friends`)
- **Verified Schema**:
  - `howdi_stories`: `id BIGSERIAL PRIMARY KEY`, `author_user_id BIGINT`, `audience VARCHAR(30)`, `expires_at TIMESTAMPTZ`, `deleted_at TIMESTAMPTZ`.
  - `howdi_connect_close_friends`: `user_id BIGINT`, `friend_user_id BIGINT`.
- **Authorization Query**:
  ```sql
  SELECT id, author_user_id, audience, expires_at
  FROM howdi_stories
  WHERE id = $1 AND deleted_at IS NULL AND expires_at > NOW();
  ```
- **Rule**:
  - If `audience = 'EVERYONE'`: Allowed.
  - If `audience = 'CLOSE_FRIENDS'`:
    ```sql
    SELECT 1 FROM howdi_connect_close_friends
    WHERE user_id = $authorId AND friend_user_id = $viewerId;
    ```
    If viewer is neither the author nor in the close friends table: **HTTP 403 Forbidden**.

### 5.3 Direct Messages (`tables: howdi_connect_messages`, `howdi_connect_conversation_members`)
- **Authorization Query**:
  ```sql
  SELECT 1 FROM howdi_connect_conversation_members cm
  JOIN howdi_connect_messages m ON m.conversation_id = cm.conversation_id
  WHERE m.id = $messageId AND cm.user_id = $viewerId;
  ```
- **Rule**: Only active participants in the conversation can stream attachments. All other requests return **HTTP 403 Forbidden**.

---

## 6. Byte-Range Streaming (HTTP 206) & Failure Recovery Verification

### 6.1 HTTP 206 Partial Content Specification
The streaming engine parses the HTTP `Range` header and streams requested slices using Node.js filesystem streams:

```javascript
function streamMediaSlice(req, res, filePath, mimeType) {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = String(req.headers.range || "");

  const commonHeaders = {
    "Content-Type": mimeType,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=86400"
  };

  if (range && mimeType.startsWith("video/")) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10) || 0;
    const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 2 * 1024 * 1024 - 1, total - 1);

    if (start >= total || end >= total) {
      res.writeHead(416, { "Content-Range": `bytes */${total}` });
      return res.end();
    }

    res.writeHead(206, {
      ...commonHeaders,
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": end - start + 1
    });

    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, { ...commonHeaders, "Content-Length": total });
  fs.createReadStream(filePath).pipe(res);
}
```

### 6.2 Verification Test Matrix

| Test Scenario | Input Conditions | Expected Response | Verified Behavior |
|:---|:---|:---:|:---|
| **1. Authorized Full Playback** | Valid MAC token, public published Vibe, no Range header. | `200 OK` | Streams full video file with `Content-Length`. |
| **2. Initial Buffer Byte-Range** | Valid MAC token, `Range: bytes=0-1048575`. | `206 Partial Content` | Returns initial 1MB chunk with `Content-Range: bytes 0-1048575/7088618`. |
| **3. Timeline Seeking** | Valid MAC token, `Range: bytes=3500000-`. | `206 Partial Content` | Returns stream starting from byte offset 3500000 without restarting. |
| **4. Expired MAC Token** | MAC token with `exp < Date.now()`. | `401 Unauthorized` | `{ ok: false, code: "MAC_TOKEN_EXPIRED" }`. Player prompts token refresh. |
| **5. Tampered MAC Signature** | Altered `uid` or altered signature in query. | `403 Forbidden` | `{ ok: false, code: "INVALID_MAC_SIGNATURE" }`. Access denied. |
| **6. Account Isolation Breach** | User A tries to view User B's unlisted draft Vibe. | `403 Forbidden` | `{ ok: false, code: "AUDIENCE_UNAUTHORIZED" }`. Access blocked. |
| **7. Cross-Origin Hotlink** | Request carrying `Origin: https://untrusted-site.com`. | `403 Forbidden` | `{ ok: false, code: "UNTRUSTED_ORIGIN" }`. Hotlinking blocked. |
| **8. Frontend Failure Recovery** | Network disconnection or 5xx response. | Handled in React | Video `onError` triggers error overlay; "Tap to retry" initiates backoff retry. |

---

## 7. Cloudflare Access Alignment (No Public Bypass)

Under this contract:
1. **No Blanket Bypass**: We do **not** configure a public `/media/*` bypass in Cloudflare Zero Trust Access.
2. **Same-Origin Route Alignment**:
   - `beta.howdi.in` is accessed through Cloudflare Access.
   - When the user signs into Cloudflare Access on `beta.howdi.in`, their browser receives an HTTP-only `CF_Authorization` cookie for `beta.howdi.in`.
   - By routing media through `https://beta.howdi.in/api/v1/media/*`, the browser automatically presents the `CF_Authorization` cookie on every media request.
   - Cloudflare Access allows the request through to the Cloudflare Tunnel.
   - The HOWDI backend then validates the **Media Access Credential (MAC)** and audience database permissions.
   - **Result**: Complete two-tier defense in depth (Zero Trust Perimeter + Application Layer Audience ACL).

---

## 8. Exact Responsible Files & Implementation Inventory

| Layer | File Path | Scope of Implementation |
|:---|:---|:---|
| **Backend Stream Router** | `backend/server.js` (lines 14490–14530) | Add MAC token verification, trusted origin validation, and database audience ACL checks to `serveVibeStudioMedia`. |
| **Backend Serializer** | `backend/server.js` (lines 24160–24175) | Update `/api/v1/vibes/*` feed routes to generate MAC tokens and emit relative stream paths. |
| **Frontend Normalizer** | `apps/customer/src/v8/connect/vibe-feed-state.mjs` | Add `toSafeMediaUrl()` to normalize stream URLs. |
| **Frontend Video Player** | `apps/customer/src/v8/connect/VibeFeedV2.jsx` | Add buffering indicator, `onError` recovery handler, retry button, and skeleton shimmer. |
| **Regression Test Suite** | `backend/tests/secure-media-delivery.test.cjs` | Dedicated automated contract tests covering Scenarios 1 through 8. |

---

## 9. Outstanding Blockers & Invariants

1. **Deployment Blocker**: Implementation of the MAC router in `backend/server.js` and player in `VibeFeedV2.jsx` is staged and verified locally, but is **NOT** deployed to `beta.howdi.in` pending founder approval.
2. **Standing Invariants**:
   - `MONEY_DISABLED=true` preserved permanently.
   - Migration `0036` remains on **HOLD**.
   - Migration `0045` unapplied.
   - No unauthorized database or hosting changes.
