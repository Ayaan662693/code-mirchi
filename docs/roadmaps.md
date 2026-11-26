# Roadmap maintenance

## Content

`roadmap-catalog.js` is the shared catalog used by browser and server. Keep roadmap IDs and topic IDs stable: they identify saved progress. Each node needs a title, explanation, exercise, completion criteria, resource links, suggested practice minutes, and prerequisite IDs. Dependencies must reference earlier nodes and form an acyclic graph. Optional branches do not count toward core completion. Skipped topics unlock suggested successors but never count as completed.

The five degree maps adapt the existing semester/task data. Server curriculum takes priority, with `roadmaps_data.js` as a fresh-install fallback. Never rename a legacy task ID without a migration. Degree duration varies by institution; the existing eight-semester guide is a flexible companion, not an assertion about every program.

Resource review dates record the actual review date, not the current date at render time. The initial resources were checked on 19 November 2026. ICPC requires JavaScript and SIH blocked automated reading, so those links do not display a review date. Official program pages remain the authority for dates and eligibility. No application-open claims are inferred from a preparation path.

## Data and endpoints

- `GET /api/learning-paths`: public catalog.
- `GET /api/student/learning`: private progress and settings.
- `PUT /api/student/learning/:roadmapId/nodes/:nodeId`: status (`not_started`, `learning`, `completed`, `skipped`).
- `PUT /api/student/learning-settings`: active path, weekly minutes (30–1200), and up to three unique topic IDs per path.
- `POST /api/student/roadmap-reports`: validated topic reference, reason, and optional details; reports enter the existing admin queue as kind `roadmap`.

Writes require a student session and matching `student_id` in the body to reject saves from a stale account view. The common same-origin middleware protects mutations. `student_roadmap_nodes` and `student_roadmap_settings` belong to students with cascading deletion and are included in account exports. Degree completion writes to the existing `student_task_progress` table in the same transaction. Guests use `cm_learning_guest_v1` in local storage; guest state is not silently merged into an account.

## Verification

`npm test` covers catalog integrity, progression semantics, budget limits, unauthorized requests, account isolation, legacy progress compatibility, reports, exports, and deletion, alongside the existing account tests. `npm run build` and `npm run lint` validate the server. Browser checks cover desktop maps, 390px mobile lists and topic sheets, reload persistence, weekly pins, dashboard navigation, keyboard dismissal, fullscreen, and degree filtering.

## Source-control hygiene

Do not commit `.env`, SQLite databases, backups, dependency directories, or generated bundles. Restore private data through a separate backup process. Screenshots must contain public UI or synthetic test data only.
