# Code Mirchi

![Code Mirchi logo](./logo.svg)

Code Mirchi is a student career launchpad for Indian engineering students. It brings degree roadmaps, personalized weekly focus, hackathons, internships, team discovery, project blueprints, resume tools, and learning resources into one place.

## Run locally

Requirements: Node.js 22.13 or newer (the server uses `node:sqlite`).

```sh
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`. The app uses `PORT` if configured, otherwise port 3000. `.env` is read by the server at startup and is ignored by Git. Set a long random `ADMIN_API_KEY` in your environment settings or private `.env`; never commit it. Databases, backups, and credentials are excluded from source control.

### Sign-in providers

Email and password accounts work with no third-party setup. Google and phone OTP are optional server-side integrations:

- Set `PUBLIC_ORIGIN` to the exact public origin, such as `https://codemirchi.example`.
- For Google, create a Web application OAuth client, add `${PUBLIC_ORIGIN}/api/auth/google/callback` as an authorised redirect URI, and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- For phone OTP, create a Twilio Verify Service and set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID`. Keep these values in the server environment.
- Add a long random `ADMIN_API_KEY`. Admin access is available from My account → Admin and expires after four hours.

The account screen reports provider readiness. A missing provider configuration fails closed and leaves email sign-in available; it never pretends that Google or SMS verification succeeded.

### Workspace features

Signed-in students have a personalized dashboard, a private calendar, and a My projects page. The calendar combines saved listings with roadmap tracker dates and exports an `.ics` snapshot for Google Calendar, Apple Calendar, or Outlook. Finished projects can be imported into private resume and portfolio drafts. Review imported content before sharing it.

## Student features

- Create a student account or use a local browser profile.
- Save degree, year, semester, interests, target role, and weekly time budget.
- Track roadmap tasks, bookmarks, and practical next steps for projects, applications, interview prep, and resume updates.
- Browse hackathons, internship listings, team posts, project ideas, and learning resources.

Signed-in student profile data, roadmap completion, saved listings, and dashboard items are stored per account in SQLite. If a student uses the profile without signing in, the profile, checklist, and bookmarks remain in that browser's local storage. Use HTTPS in production so session cookies are protected in transit.

## Interactive roadmaps

Open `/degree-roadmaps` for 14 original learning paths: nine career, skill, contest, and open-source paths plus five degree curricula. Course and Competitive remain separate. Each topic includes prerequisites, free resources, an exercise, completion criteria, and four progress states.

Use map or list view, filter degree maps by semester, and pin up to three topics to a weekly time budget. Signed-in progress and preferences persist per student. The dashboard shows the current path, next topic, weekly focus, and a progress chart. Guest progress stays in the browser and is separate from account progress.

Existing degree task IDs are preserved; completion is shared with the classic semester checklist. Topic reports enter the administrator listing-review queue. See [roadmap maintenance](docs/roadmaps.md) for content and API details.

## Project structure

- `index.html` contains the main responsive website and its client-side interactions.
- `roadmap-catalog.js` contains the learning paths and degree-map adapter.
- `roadmap-ui.js` and `roadmap-ui.css` provide the interactive library, maps, topic panels, and dashboard graph.
- `roadmaps_data.js` supplies the degree curriculum fallback; `roadmap.html` is the legacy page.
- `server/roadmaps.ts` validates and saves learning progress and preferences.
- `india_map_data.js` supplies geographic content.
- `server.ts` exposes the Express API.
- `server/db.ts` manages SQLite schema and data access.
- `launchpad.db` is the local development database; back it up before replacing or migrating it.

## Scripts

- `npm run dev` starts the local server.
- `npm run build` bundles the server.
- `npm start` runs the built server.
- `npm run lint` checks TypeScript types.
- `npm test` runs account and roadmap integration tests against temporary databases.

## Code Mirchi 2.0 status

The 2.0 feature set includes student accounts, private profile/progress/bookmark storage, weekly planning inputs, a practical progress dashboard, team join requests, listing reports, and administrator-recorded verification dates. A mobile review covered the home page and key student flows at a 390 px viewport; it caught and fixed an overlapping Team Finder heading, narrow portfolio form fields, and a missing account action in the mobile menu. Dialogs now leave keyboard and screen-reader navigation while closed, search fields have accessible names, and map/team filter controls have group labels. This is a focused review, not a formal accessibility certification.

## Screenshots

![Roadmap library](screenshots/roadmap-library.jpg)

![Interactive roadmap and weekly focus](screenshots/roadmap-map.jpg)

## Team posts and listing review

Team posts now belong to the signed-in student who created them. Other students can send a private join request with a short skills note; the post owner can accept or decline it. Accepting checks remaining capacity and updates the member count. Older posts created before accounts have no owner, so they remain visible as legacy posts but cannot accept requests; owners should repost them from an account.

Students can report expired or incorrect opportunities and events, or old team posts. Reports are stored for an administrator to review. With `ADMIN_API_KEY` configured, administrators can:

- `GET /api/admin/listing-reports?status=open` with an `x-admin-key` header.
- `PATCH /api/admin/listing-reports/:reportId` with `{ "status": "actioned", "reviewer_note": "..." }` to record review.
- `POST /api/admin/listings/opportunity/:id/verify` or `/api/admin/listings/event/:id/verify` with `{ "verification_note": "Checked against the official listing" }` to record a verification date.

Only use the verify action after checking the official source. Listings with no recorded review show “Last verified: Not recorded.” Verification actions and reports are not automatic.
