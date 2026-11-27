# Medis REST MVP mock (**test-only**)

OpenAPI-shaped Softeh Medis REST mock for MedicApp Preview / Staging.
**Not a Softeh production service. No real patient data. No real credentials.**

Branch: `feature/medis-rest-mock-mvp`

## Run

```bash
npm install
npm start
```

Listens on `HOST` (default `0.0.0.0`) and `PORT` (default `4000`).

Default synthetic header (override in env for Render):

```http
AccessToken: medis-mock-access-token-local-only
```

Env:

| Variable | Purpose |
|----------|---------|
| `PORT` | Listen port (Render sets this) |
| `HOST` | Bind address (default `0.0.0.0`) |
| `MEDIS_MOCK_ACCESS_TOKEN` | Synthetic REST AccessToken (required on Render) |
| `MEDIS_MOCK_DEFAULT_CABINET` | Mock Cabinet for CreateAppointment (default `1`) |
| `MEDIS_MOCK_STATUS_CREATED` | Mock appointment Status integer (default `1`) |
| `MEDIS_MOCK_INTERVAL_OFFSET_DAYS` | Days ahead for synthetic slots (default `14`) |
| `MEDIS_MOCK_STORE` | `memory` (default, volatile) \| `file` (local/offline only) \| `postgres` (Render-durable) |
| `MEDIS_MOCK_STORE_PATH` | Required when `MEDIS_MOCK_STORE=file` — JSON state path |
| `MEDIS_MOCK_DURABLE_DATABASE_URL` | Required when `MEDIS_MOCK_STORE=postgres` — dedicated mock Postgres URL |

Appointment IDs start at **360000** (or higher if the durable counter / max id is already above that). Legacy meta values such as `350091` are advanced on init without deleting existing rows.

### Durable storage (Render)

Render free/ephemeral disks are **not** durable. For appointments that survive restarts:

1. Provision a **dedicated** Render Postgres (or other Postgres) for this mock only.
2. Set `MEDIS_MOCK_STORE=postgres`.
3. Set `MEDIS_MOCK_DURABLE_DATABASE_URL` to that instance’s connection string.
4. Do **not** point this URL at MedicApp Staging/Production Supabase.

If `MEDIS_MOCK_STORE=postgres` (or `file`) is set but configuration/backend is missing or unreachable, the process **exits** and does **not** fall back to memory.

`pg` is a production dependency so `Dockerfile` `npm install --production` includes it for `MEDIS_MOCK_STORE=postgres`.

`MEDIS_MOCK_STORE=file` is for offline tests / local experiments only — not for Render durability.

## Health

`GET /healthz` → `{ ok, mockOnly: true, testOnlyMarker: "MEDIS_REST_MOCK_MVP", ... }`  
Never returns the AccessToken value.

## Test

```bash
npm test
```

## Docs

See `MOCK_ASSUMPTIONS.md` for Cabinet / Status / PatientId mock-only rules.

## Legacy RPC

`POST /api/v1/rpc` remains available for obsolete demos (token-in-body). Royal Medis REST work must use `/api/v1/...` REST routes with `AccessToken`.

## Render (manual — do not reuse legacy service)

Prefer a **new** Render Web Service so the existing RPC mock consumers stay on `main`.

| Setting | Value |
|---------|--------|
| Repository | `https://github.com/vladstoica15/softeh-mock-server` |
| Branch | `feature/medis-rest-mock-mvp` |
| Runtime | Node (or Docker via existing `Dockerfile`) |
| Build command | `npm install` |
| Start command | `npm start` |
| Health check path | `/healthz` |
| Env | `MEDIS_MOCK_ACCESS_TOKEN=<synthetic mock-only secret>` |
| Env (durable UAT) | `MEDIS_MOCK_STORE=postgres` + `MEDIS_MOCK_DURABLE_DATABASE_URL=<dedicated mock Postgres>` |

Do not point this service at Production Softeh. Do not put real Softeh tokens in env.
Do not reuse MedicApp Staging/Production databases as the mock store.

## Safety

- Do **not** deploy this branch onto the existing Render service without a separate review.
- Do not use real Softeh credentials or real patient data.
- Do not log AccessToken values.
