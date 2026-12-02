# HOWDI Standalone Website Preview (Revision 2) — Hosting & Rollback

- **Source Package:** `HOWDI-CW2-LIGHT-REVIEW-REV2.zip` (`11eiZzF3mMgru8ROlxsrAZaaQ0cwUh69Q`)
- **ZIP SHA-256:** `1b3bedff27f89052f4d48f44b421854f9f16646572ec8970c6f1a3f81fbf0b24`
- **HTML SHA-256 (`index.html`):** `e732cac9e65eb6920f29c909f00b731c16e95da8f2c43c1c945b53e67850063e`
- **Cloudflare Pages Asset Hash:** `b6cd84b6118c1552d5e9ae8f9dab223d`
- **Previous Reviewed Original (Drive):** `HOWDI-CW2-LIGHT-REVIEW.zip` (`1gckMKCd4FPkwR27Y14F7Xmdm7NGXxHz0`), `CW2-HOWDI-LIGHT-LANDING-HANDOFF.zip` (`1-SQlipOn3K2y8O4YF7MKlJtzKfYLxtKA`), `HOWDI-coming-soon-original-dark-fixed.html` (`1pOvKYUSf8Zumd5OnaAtGKTqlVSCKz5fg`)

## Hosting Isolation
- Hosted on an isolated Cloudflare Pages **preview** branch (`cw2-light-rev2`) under `howdi-landing` (`eb370f9cb7946cd3fed0c6b2a16ac75b`).
- `howdi.in` production (`ca0bbdd3-5fad-41f7-b122-eefd9b1a837f`, `/index.html` Blake3 `53806df88ee52f340cbdf882bcb5f446`, `/admin.html` Blake3 `a4e0a4b3489a6625f4bfcd43972137bb`) is untouched.
- `beta.howdi.in` (`howdi-beta`, `18af693f-b608-4fef-ac2c-5cda10d9c840`, Access apps, and `beta.howdi.in/api/*` worker route `howdi-preview-api-proxy-20261111`) is untouched.
- `MONEY_DISABLED=true`. All demos are local and fictional.

## Rollback
1. Preview branch isolation: `howdi.in` production remains on `ca0bbdd3-5fad-41f7-b122-eefd9b1a837f`.
2. To remove the preview deployment: `DELETE /accounts/eb370f9cb7946cd3fed0c6b2a16ac75b/pages/projects/howdi-landing/deployments/<preview_deployment_id>`.
3. If `howdi.in` production is ever promoted and needs rollback: `POST /accounts/eb370f9cb7946cd3fed0c6b2a16ac75b/pages/projects/howdi-landing/deployments/ca0bbdd3-5fad-41f7-b122-eefd9b1a837f/rollback`.
