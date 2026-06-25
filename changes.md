# Changes Made

## 1) Backend configuration made Docker/runtime-friendly
**File:** `volunteer/src/main/resources/application.yaml`

- Replaced hardcoded/placeholder values with environment-variable based properties and defaults.
- Fixed CORS property structure to match the existing Java config (`cors.allowed.origin`, `methods`, `headers`, `credentials`).
- Added runtime-configurable datasource values.
- Added Zoom configuration keys expected by code:
  - `zoom.api.base-url`
  - `zoom.oauth.account-id`
  - `zoom.oauth.client-id`
  - `zoom.oauth.client-secret`

## 2) Added Docker Compose for local backend stack
**File:** `volunteer/docker-compose.yaml`

- Added a `postgres` service (PostgreSQL 16) with healthcheck and persistent volume.
- Added a `volunteer` service that:
  - builds from the existing `Dockerfile`
  - depends on healthy postgres
  - exposes port `8080`
  - receives datasource/CORS/Zoom environment variables

## 3) Added environment template
**File:** `volunteer/.env.example`

- Added template values for:
  - Postgres database/user/password/port
  - Backend port
  - CORS origin/methods/headers/credentials
  - Zoom API base URL and OAuth credentials placeholders

## 4) Updated backend README with Compose flow
**File:** `volunteer/README.md`

- Added a new section: **Run with Docker Compose (recommended for local backend setup)**.
- Included commands for:
  - copying `.env.example` to `.env`
  - filling required Zoom credentials
  - starting services with `docker compose up --build -d`
  - verifying API/Swagger endpoints
- Added notes about default local CORS and DB settings.

## 5) Fixed Docker runtime crash (`no main manifest attribute`)
**File:** `volunteer/Dockerfile`

- Updated container entrypoint from `java -jar /app/app.jar` to:
  `java -cp /app/app.jar org.sfa.volunteer.VolunteerApplication`
- Reason: current Maven build uses `maven-shade-plugin`, and the generated jar did not include a `Main-Class` manifest required by `java -jar`.
- This lets Docker start the Spring Boot app explicitly by main class.

## 6) Fixed Hibernate startup error on `users` table
**File:** `volunteer/src/main/java/org/sfa/volunteer/model/User.java`

- Changed user ID generation strategy from `GenerationType.IDENTITY` to `GenerationType.UUID` for `String id`.
- Reason: PostgreSQL identity columns require numeric types; using `IDENTITY` on a string caused:
  `illegal identity column type`.

## 7) Added local runtime env file for Docker Compose
**File:** `volunteer/.env`

- Created `.env` so Docker Compose can load local runtime values.
- Includes DB, CORS, and Zoom OAuth environment variables used by `docker-compose.yaml`.
- `CORS_ALLOWED_ORIGIN` is set to `http://localhost:5173` for local webapp-to-backend calls.

## 8) Fixed meeting persistence failure for long Zoom URLs
**File:** `volunteer/src/main/java/org/sfa/volunteer/entities/Meeting.java`

- Updated `joinUrl` column mapping to `TEXT`.
- Updated `startUrl` column mapping to `TEXT`.
- Reason: Zoom `start_url` (and sometimes `join_url`) can exceed 255 characters, which caused:
  `value too long for type character varying(255)` when saving a created meeting.

## Problems Faced During Setup and Testing

1. **Backend branch/output validation confusion**
- Initial shell branch checks returned empty output in this environment, so branch verification was done by reading `.git/HEAD` directly.

2. **Frontend/backend contract mismatch**
- Frontend Zoom service used placeholder endpoints (`/v1/meeting/create`, `/v1/meeting/store`) and payload shape different from backend (`/0.0.1/meetings` with `CreateMeetingRequest`).

3. **CORS config key mismatch**
- `application.yaml` used keys like `allowed-origin`, while `CorsConfiguration` expected `cors.allowed.origin` style keys.
- This created a potential startup/runtime config mismatch until normalized.

4. **Docker startup failure: non-executable jar**
- Container failed with `no main manifest attribute, in /app/app.jar`.
- Cause: current Maven build/shade output did not provide manifest entry expected by `java -jar`.

5. **Hibernate startup failure on user ID mapping**
- App failed with `illegal identity column type`.
- Cause: `String` primary key in `model/User` used `GenerationType.IDENTITY` (numeric identity strategy).

6. **Zoom API auth/scopes failures**
- First failures were `401`/invalid token and then Zoom `4711` scope errors.
- Missing required meeting creation scope in token (`meeting:write:meeting:admin` or equivalent) blocked `POST /v2/users/me/meetings`.

7. **Credential/scope propagation confusion**
- Zoom app UI showed selected scope, but newly generated token initially still had old scopes.
- Required save/activation and fresh token generation from the correct app credentials.

8. **Schema migration limitation on existing DB**
- Even after entity update to `TEXT`, existing PostgreSQL schema continued failing with `varchar(255)` constraint due to prior table definition.
- Required either explicit schema alteration or full volume reset (`docker compose down -v`) to rebuild schema cleanly.

## Detailed Problem Log (All Issues)

### 1) Backend branch/output validation confusion
- **Symptom**
  - Normal git branch/status commands did not show reliable output in this shell context initially.
- **Root cause**
  - Command output behavior was inconsistent in this environment for those calls.
- **Impact**
  - Risk of applying changes on wrong branches.
- **Resolution**
  - Verified branch refs directly via `.git/HEAD` in each repo to confirm:
    - `webapp` -> `test`
    - `volunteer` -> `1161-zoom-meeting`

### 2) Frontend/backend contract mismatch for Zoom
- **Symptom**
  - Frontend used placeholder endpoints (`/v1/meeting/create`, `/v1/meeting/store`) and placeholder payload shape.
  - Backend implemented real endpoint `POST /0.0.1/meetings` with `CreateMeetingRequest`.
- **Root cause**
  - Integration in frontend had not been completed against the backend API contract.
- **Impact**
  - Zoom modal confirm could not create real meetings.
- **Resolution**
  - Updated service and modal logic to use backend endpoint and backend payload/response structure.

### 3) CORS property structure mismatch
- **Symptom**
  - Config class (`CorsConfiguration`) expected `cors.allowed.origin` keys, while YAML initially used a different naming pattern.
- **Root cause**
  - Property names in `application.yaml` drifted from config class expectations.
- **Impact**
  - Potential CORS misconfiguration and blocked browser calls from frontend.
- **Resolution**
  - Standardized YAML property structure and wired values via environment variables.

### 4) Docker startup crash with jar execution
- **Symptom**
  - Container looped with error: `no main manifest attribute, in /app/app.jar`.
- **Root cause**
  - Build output did not expose expected manifest main entry for `java -jar`.
- **Impact**
  - Backend service could not boot in Docker.
- **Resolution**
  - Switched Docker entrypoint to explicit classpath main-class launch.

### 5) Hibernate startup failure on `User` ID generation
- **Symptom**
  - Startup failed with `illegal identity column type`.
- **Root cause**
  - `String` PK was annotated with `GenerationType.IDENTITY`, which is not appropriate for string IDs in PostgreSQL.
- **Impact**
  - Application failed before serving endpoints.
- **Resolution**
  - Switched string ID generation strategy to UUID-based generation.

### 6) Zoom auth and scope failures
- **Symptom**
  - Requests failed with invalid token/scope errors (`401`, Zoom code `4711`).
- **Root cause**
  - Tokens initially lacked required scope for creating meetings.
- **Impact**
  - Backend Zoom call to `/v2/users/me/meetings` failed.
- **Resolution**
  - Updated Zoom app scopes, re-saved/re-activated app, generated fresh token, and validated scopes before retry.

### 7) Scope propagation confusion after UI updates
- **Symptom**
  - Zoom app UI showed selected permission, but generated token still returned old scope set.
- **Root cause**
  - Scope changes were not yet reflected in active token lifecycle (needed fresh activation/token regeneration).
- **Impact**
  - False assumption that permissions were correct while runtime calls still failed.
- **Resolution**
  - Re-generated token and explicitly checked `$tokenResp.scope` each cycle.

### 8) Database schema limitation on long URL fields
- **Symptom**
  - `POST /0.0.1/meetings` failed on insert with `value too long for type character varying(255)`.
- **Root cause**
  - Zoom `start_url`/`join_url` can exceed 255 chars, but table initially had varchar-limited columns.
- **Impact**
  - Meeting creation succeeded at Zoom API layer but failed while persisting to DB.
- **Resolution**
  - Changed entity URL columns to `TEXT` and ensured DB schema reflected that type.

### 9) Existing DB schema not auto-widened
- **Symptom**
  - Same varchar-length error persisted after code-level entity updates.
- **Root cause**
  - Existing table schema remained constrained; `ddl-auto=update` did not reliably widen existing columns.
- **Impact**
  - Confusing state where code looked fixed but runtime still failed.
- **Resolution**
  - Applied schema refresh via volume reset (`docker compose down -v`) and rebuilt stack.

### 10) Wrong docker compose context
- **Symptom**
  - Running compose commands from `D:\Downloads` used unrelated compose files and produced irrelevant warnings.
- **Root cause**
  - Commands were executed outside target project directory.
- **Impact**
  - Misleading service status/logs during debugging.
- **Resolution**
  - Standardized compose operations from `volunteer` directory (or explicit `-f` file path).

### 11) Environment split between hosted request APIs and local Zoom backend
- **Symptom**
  - With local base URL: request creation failed (`v1/request/*` unavailable).
  - With hosted base URL: request creation worked, but Zoom scheduling hit network/CORS mismatch because meeting endpoint was local.
- **Root cause**
  - Frontend depends on two backend domains/services in this setup.
- **Impact**
  - End-to-end dashboard -> request -> volunteer -> zoom flow could not run seamlessly under one base URL in local test mode.
- **Resolution**
  - Documented Option A tradeoff, and recommended unified hosted backend/API-gateway routing for full end-to-end flow.

### Detailed Database Schema Problem (Meeting Table)

- **Symptom observed**
  - `POST /0.0.1/meetings` returned `500` with:
    - `DataIntegrityViolationException`
    - `ERROR: value too long for type character varying(255)`
  - Failure occurred during insert into `meeting` table in `ZoomServiceImpl.createMeeting(...)`.

- **Root cause**
  - Zoom API returns long URLs, especially `start_url` (contains a long `zak` token).
  - JPA default string mapping (without explicit length/type) creates `varchar(255)`.
  - In `Meeting` entity, URL fields were initially mapped as regular strings, so persisted schema had 255-char limits.

- **Why code change alone did not immediately fix it**
  - Updating entity annotations to `columnDefinition = "TEXT"` changes model intent, but existing DB columns may remain unchanged.
  - With existing persisted volume/data, Hibernate `ddl-auto=update` did not reliably widen old `varchar(255)` columns in place.
  - This created a mismatch: code expected `TEXT`, DB still enforced `varchar(255)`.

- **How it was resolved**
  - Entity mapping fix:
    - `Meeting.joinUrl` -> `TEXT`
    - `Meeting.startUrl` -> `TEXT`
  - Database schema reset/fix:
    - Either alter columns manually to `TEXT`, or recreate DB volume:
      - `docker compose down -v`
      - `docker compose up --build -d`
  - Verification:
    - `\d meeting` showed `join_url` and `start_url` as `text`.
    - Endpoint then returned `200` and persisted meeting successfully.

- **Prevention guidance**
  - For any tokenized URL/opaque external strings, prefer `TEXT` (or sufficiently large explicit length) from day one.
  - For schema-changing fixes in Dockerized local DBs, verify actual DB column types after restart instead of relying only on entity annotations.



## Current Status

- [x] Backend Docker stack (`postgres` + `volunteer`) runs successfully via `volunteer/docker-compose.yaml`.
- [x] CORS is aligned for local frontend origin (`http://localhost:5173`).
- [x] Zoom OAuth token generation works with current credentials/scopes.
- [x] Zoom meeting creation endpoint in backend (`POST /0.0.1/meetings`) succeeds and returns `200`.
- [x] Meeting persistence now supports long Zoom URLs (`join_url`/`start_url` stored as `TEXT`).
- [x] Frontend Zoom flow is wired to backend endpoint contract (`/0.0.1/meetings`).

## 9) Wired frontend Zoom flow to backend endpoint contract
**Files:** `webapp/src/services/meetingServices.js`, `webapp/src/pages/RequestDetails/HelpingVolunteers.jsx`

- Updated frontend meeting service to call backend `POST /0.0.1/meetings`.
- Added response unwrapping for backend `SaayamResponse` (`response.data.data`).
- Replaced modal TODO confirm logic with actual API integration.
- Added payload mapping from UI to backend contract:
  - `topic`
  - `startTime` (from selected date + time)
  - `durationMinutes`
  - `hostUserId` (from auth user state)
  - `attendeeEmails` (selected volunteers)
- Added runtime validation/error handling and loading state updates during meeting scheduling.

## 10) Switched webapp API base URL to hosted backend (Option A)
**File:** `webapp/.env`

- Updated `VITE_BASE_API_URL` from local volunteer backend (`http://localhost:8080`) to hosted API (`https://api.help-for-everyone.org/`).
- Reason: Help Request UI depends on `v1/request/*` endpoints not available in the local `volunteer` service.
- Kept the local URL as a commented fallback for local-only testing.
