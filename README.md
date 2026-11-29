# Rapor Digital Pesantren (RDP)

Web application for pesantren student/teacher records, score entry, period locking, grade ledgers, and printable Arabic/Indonesian report cards (Rapor).

## Architecture

- **Production (Cloudflare Workers + D1 + Static Assets):**
  - Entry point: `worker.js`
  - Shared validators & security headers: `shared/validation.js`
  - Static frontend & vendor bundles: `public/` (`public/rdp_pesantren.html`, `public/assets/app.css`, `public/assets/tailwind.min.css`, `public/js/*.js`, `public/vendor/`)
  - Database: Cloudflare D1 (`rdp-db`, configured in `wrangler.jsonc`; reference schema in `migrations/`)
- **Local Fallback (Node.js + SQLite):**
  - HTTP server: `server.js` (serves `public/rdp_pesantren.html` and static assets)
  - SQLite layer: `db.js` (`node:sqlite` `DatabaseSync`, default `rdp.db`)

## Local Development

Requirements: Node.js 22+ (tested on Node 24 with built-in `node:sqlite`).

```powershell
npm install
npm start
```

By default the local server listens on `http://localhost:3000`.

### Build, Syntax Checks & Tests

```powershell
npm run build:css   # Recompile public/assets/tailwind.min.css from public HTML + JS
npm run check       # Syntax-check all JS, validate wrangler.jsonc, verify asset links/versions
npm test            # Run check + unit tests (tests/validation.test.js)
```

### Environment Variables (`server.js` / `db.js`)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP listening port |
| `HOST` | `0.0.0.0` | Bind address |
| `DB_PATH` | `./rdp.db` | SQLite database file path |
| `TRUST_PROXY` | unset | Set to `1` or `true` behind a reverse proxy to honor `X-Forwarded-Proto` / `CF-Connecting-IP` |

## Cloudflare Workers Deployment

`server.js` and Workers Static Assets both serve from `public/rdp_pesantren.html`:

```powershell
npm run build:css
npm test
npx wrangler deploy --dry-run
npx wrangler deploy
```

## Security, Monitoring & Edge Rate Limiting

- **Security headers:** `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `Permissions-Policy`, plus `Strict-Transport-Security` on HTTPS (`worker.js`).
- **Health endpoint:** `GET /api/health` checks D1/SQLite connectivity (`200` / `503`).
- **Public branding endpoint:** `GET /api/public/branding` (`Cache-Control: no-store`, returns pesantren branding + `adminWhatsapp` linked to login **Hubungi Operator**).
- **Cloudflare Observability:** Logs and Traces enabled in `wrangler.jsonc` (`observability.enabled` + `observability.traces.enabled`); activity logs run non-blocking via `ctx.waitUntil`.
- **Edge Brute-Force Protection (Recommended):** In addition to the Worker's per-isolate rate limiter, add a Cloudflare Dashboard WAF Rate Limiting rule on `POST /api/login` and `PUT /api/me/password` for global edge enforcement.

## Database Backup, Restore & Emergency Rollback

### Backup D1 before risky migrations
```powershell
npx wrangler d1 export rdp-db --remote --output=backup_d1.sql
```
Admin users can also download a D1-compatible SQL dump or SQLite snapshot directly in the app (**Admin → Backup Database** → `GET /api/backup/db`).

### Restore D1 from SQL dump
```powershell
npx wrangler d1 execute rdp-db --remote --yes --file=backup_d1.sql
```

### Emergency Worker Rollback
```powershell
npx wrangler deployments list
npx wrangler rollback <VERSION_ID>
```

## Admin & Default Passwords

- Configure the operator WhatsApp number under **Admin → Informasi Admin** so **Hubungi Operator** on the login page opens `https://wa.me/...`.
- Bulk-imported **students** without an existing user account receive username = `NISN` (or `NIS` fallback) and initial password `mtswihebat`.
- Bulk-imported **teachers** with an empty password or `guru123` receive username = `NUPTK` and initial password `guru123`.
- Logins using default passwords receive `mustChangePassword: true` and are prompted to update via **Ganti Password** (`PUT /api/me/password`).
