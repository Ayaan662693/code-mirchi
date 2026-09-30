# CODE MIRCHI — Base44 Dev Notes

## Stack
- Node 22 + Express + TypeScript, served via `tsx server.ts` (single process on port 3000).
- Database: built-in `node:sqlite` (`DatabaseSync`) writing to `launchpad.db` at the repo root. No external DB service.
- Frontend is static HTML/JS (`index.html`, `india_map_data.js`, `roadmaps_data.js`) served by the same Express process; `app.get('*')` falls back to `index.html` for SPA routing.

## Running in Base44
- `docker compose -f docker-compose.base44.yml up -d` — uses `node:22` base image, bind-mounts the repo at `/app`, runs `npm install && npx tsx watch server.ts` for live reload of server changes.
- Healthcheck probes `GET /` on port 3000.
- No external credentials required to boot. `ADMIN_API_KEY` defaults to `launchpad-admin-secret-key-2026` in code if unset.

## Notes
- `node:sqlite` is experimental in Node 22 — an `ExperimentalWarning` on startup is normal.
- Static file server denies `.db`, `.env`, `.md`, `backups/`, etc. — do not rely on serving those paths.
- `metadata.json` declares `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`, but no Gemini/external API calls exist in the current codebase.
