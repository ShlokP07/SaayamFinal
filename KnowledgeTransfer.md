# Knowledge Transfer — Saayam Volunteer Zoom Integration

---

## 1. Where to Find Things

### Frontend
- **Path:** `webapp/`
- React + Vite app. Main Zoom-related work is in:
  - `webapp/src/services/meetingServices.js` — API call to backend
  - `webapp/src/pages/RequestDetails/HelpingVolunteers.jsx` — scheduling modal UI
- **Branch:** `test`

### Backend
- **Path:** `volunteer/`
- Spring Boot (Java/Maven). Zoom meeting logic lives in the `ZoomService` / `ZoomServiceImpl` classes.
- **Branch:** `1161-zoom-meeting`

### JAR File (built artifact)
- **Local:** `volunteer/target/volunteer_zoom_meeting_v1.jar`
- **On S3 (cloud):** [saayam-virginia-private / lambda-artifacts_volunteer / volunteer_zoom_meeting_v1.jar](https://us-east-1.console.aws.amazon.com/s3/object/saayam-virginia-private?region=us-east-1&prefix=lambda-artifacts_volunteer/volunteer_zoom_meeting_v1.jar)

### Secrets / Environment File
- **File:** `volunteer/.env`
- Contains Postgres credentials, CORS settings, and **Zoom OAuth secrets**.
- A template with placeholders is at `volunteer/.env.example` — fill in real values before running.
- See the Zoom API setup section below.

### Zoom API Setup
1. Go to [Zoom Marketplace](https://marketplace.zoom.us) and create a **Server-to-Server OAuth** app.
2. Under **Scopes**, add: `meeting:write:meeting:admin` (or the equivalent meeting creation scope).
3. Save and activate the app, then regenerate your credentials.
4. Copy **Account ID**, **Client ID**, and **Client Secret** into `volunteer/.env`:
   ```
   ZOOM_API_BASE_URL=https://api.zoom.us/v2
   ZOOM_OAUTH_ACCOUNT_ID=<YOUR_ZOOM_ACCOUNT_ID>
   ZOOM_OAUTH_CLIENT_ID=<YOUR_ZOOM_CLIENT_ID>
   ZOOM_OAUTH_CLIENT_SECRET=<YOUR_ZOOM_CLIENT_SECRET>
   ```
5. **Important:** After changing scopes in the Zoom app UI, you must re-save, re-activate, and regenerate credentials — old tokens do not pick up new scopes automatically.

---

## 2. Frontend & Schema Changes (see `changes.md` for full detail)

### Frontend (`webapp/`)
- **Zoom flow wired to real backend** (`changes.md` item 9): `meetingServices.js` was updated to call `POST /0.0.1/meetings` on the volunteer backend instead of placeholder endpoints. The modal in `HelpingVolunteers.jsx` now maps UI fields (`topic`, `startTime`, `durationMinutes`, `hostUserId`, `attendeeEmails`) to the backend `CreateMeetingRequest` contract and unwraps the `SaayamResponse` wrapper (`response.data.data`).
- **API base URL** (`changes.md` item 10): `webapp/.env` points `VITE_BASE_API_URL` to the hosted API (`https://api.help-for-everyone.org/`) because the local volunteer service does not serve `v1/request/*` endpoints. A commented-out local URL is left as fallback for local-only testing.

### Backend Schema (`volunteer/`)
- **`Meeting` entity** (`changes.md` item 8): `joinUrl` and `startUrl` columns changed from default `varchar(255)` to `TEXT` — Zoom URLs (especially `start_url`) can exceed 255 characters.
- **`User` entity** (`changes.md` item 6): ID generation changed from `GenerationType.IDENTITY` to `GenerationType.UUID` — PostgreSQL does not allow identity columns on `String` primary keys.
- **`application.yaml`** (`changes.md` item 1): All hardcoded values replaced with environment-variable bindings. CORS keys aligned to match what `CorsConfiguration.java` actually reads.
- If the DB already exists from before these entity changes, run `docker compose down -v && docker compose up --build -d` inside `volunteer/` to reset the schema cleanly — `ddl-auto=update` does not reliably widen existing `varchar` columns.

---

## 3. AWS Work (Partially Complete)

### What Was Done
- The built JAR (`volunteer_zoom_meeting_v1.jar`) was uploaded to S3 and a Lambda function was created as a test deployment target.

### Where Things Are on AWS
| Resource | Link |
|---|---|
| JAR on S3 | [saayam-virginia-private / lambda-artifacts_volunteer](https://us-east-1.console.aws.amazon.com/s3/object/saayam-virginia-private?region=us-east-1&prefix=lambda-artifacts_volunteer/volunteer_zoom_meeting_v1.jar) |
| Lambda function (`testVolunteerJar`) | [Lambda console — configure tab](https://us-east-1.console.aws.amazon.com/lambda/home?region=us-east-1#/functions/testVolunteerJar?subtab=envVars&tab=configure) |

### What Still Needs to Be Done
1. **Add environment variables to the Lambda function** (via the env vars tab linked above):
   - `SPRING_DATASOURCE_URL` — JDBC URL for the RDS/Postgres instance (e.g. `jdbc:postgresql://<host>:5432/saayam`)
   - `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD`
   - `ZOOM_API_BASE_URL=https://api.zoom.us/v2`
   - `ZOOM_OAUTH_ACCOUNT_ID`, `ZOOM_OAUTH_CLIENT_ID`, `ZOOM_OAUTH_CLIENT_SECRET`
   - `CORS_ALLOWED_ORIGIN` — set to the deployed frontend domain
2. **Wire the Lambda to an API Gateway** so the Spring Boot endpoints are reachable over HTTP.
3. **Verify Lambda handler**: the entrypoint used locally is `org.sfa.volunteer.VolunteerApplication` — confirm this is correct for the Lambda runtime adapter in use, or switch to a Spring Cloud Function / AWS Lambda adapter handler class if the project uses one.
4. The deployment is currently a proof-of-concept (`testVolunteerJar`). Rename/re-deploy to a production function when ready.

---

## 4. Known Database Schema Issue (Meeting Table)

### What Happened
`POST /0.0.1/meetings` returned a `500` with `DataIntegrityViolationException: value too long for type character varying(255)` when persisting a newly created Zoom meeting.

### Root Cause
Zoom's `start_url` and `join_url` fields contain a long `zak` token and routinely exceed 255 characters. The `Meeting` entity originally used default JPA string mapping, which creates `varchar(255)` columns in Postgres.

### Fix Applied
- `Meeting.joinUrl` and `Meeting.startUrl` were changed to `columnDefinition = "TEXT"` in the entity class.
- However, **Hibernate `ddl-auto=update` does not widen existing `varchar(255)` columns in place** — so the error persisted until the DB volume was reset.

### How to Apply the Fix on a Fresh or Existing Database
- **Fresh setup:** the schema will be created correctly as `TEXT` from the start — no extra steps needed.
- **Existing database (local Docker):** run the following from the `volunteer/` directory to drop and recreate the volume:
  ```bash
  docker compose down -v
  docker compose up --build -d
  ```
- **Existing database (hosted/RDS):** run this migration manually:
  ```sql
  ALTER TABLE meeting ALTER COLUMN join_url TYPE TEXT;
  ALTER TABLE meeting ALTER COLUMN start_url TYPE TEXT;
  ```
  Verify with `\d meeting` — both columns should show type `text` before testing the endpoint.

> **Action required:** This fix has only been applied and verified locally. The real/production database almost certainly still has the old `varchar(255)` schema and will hit the same error as soon as Zoom meeting creation is used. Run the two `ALTER TABLE` statements above against the production DB before enabling this feature in prod.
