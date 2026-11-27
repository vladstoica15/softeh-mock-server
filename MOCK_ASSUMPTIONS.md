# Medis REST mock — explicit assumptions

These are **local mock conventions**, not Softeh production contracts.
Validate with Softeh before MedicApp Production wiring.

## AccessToken

- Header name: `AccessToken` (OpenAPI `AccessTokenAuth`)
- Default synthetic value: `medis-mock-access-token-local-only`
- Override: env `MEDIS_MOCK_ACCESS_TOKEN` (required on Render)
- Never use a real Softeh credential in this mock
- Never log the token value

## Availability dates

- Synthetic slots use a **future** UTC calendar day: today + `MEDIS_MOCK_INTERVAL_OFFSET_DAYS` (default `14`)
- Shared by REST `GetIntervals` / `CreateAppointment` / `GetAppointmentById` and legacy RPC slot rows
- OpenAPI date-time shape: `YYYY-MM-DDTHH:mm:ss` (no timezone suffix)

## Cabinet

- OpenAPI requires `Cabinet` on `CreateAppointment`
- `GetIntervals` does **not** return Cabinet
- **Mock assumption:** `Cabinet` must equal `MEDIS_MOCK_DEFAULT_CABINET` (default `1`)
- Do not treat this as Medis production cabinet semantics

## Appointment Status

- Create response includes integer `Status`
- **Mock assumption:** `MEDIS_MOCK_STATUS_CREATED` (default `1`) means only “created in mock store”
- This does **not** claim Medis production confirmed/pending/canceled codes

## SavePatient → PatientId

- OpenAPI documents `WebResponseSuccess` with nullable `Data`
- Exact PatientId placement is **not confirmed** by Softeh
- **Mock assumption for local tests only:** `{ Code, Message, Data: { Id: <number> } }`
- MedicApp adapter should isolate this mapping behind a parse helper marked as mock-compatible until Softeh confirms

## Forced error / timeout headers (mock-only)

| Header | Effect |
|--------|--------|
| `X-Mock-Empty-Intervals: 1` | GetIntervals → 404 empty |
| `ServiceIds: ["empty"]` | GetIntervals → 404 empty |
| `X-Mock-Force-Error: 500\|503\|400` | Forced HTTP error |
| `X-Mock-Force-Timeout-Ms: <n>` | Hold response ~n ms then 504 (or client abort) |

## Appointment persistence

- Default `MEDIS_MOCK_STORE=memory` is **volatile** (lost on Render restart/redeploy)
- Durable hosted UAT requires `MEDIS_MOCK_STORE=postgres` + `MEDIS_MOCK_DURABLE_DATABASE_URL`
- File store (`MEDIS_MOCK_STORE=file`) is for offline tests only — Render disk is ephemeral
- Durable modes never silently fall back to memory
- Appointment IDs are monotonic and must not reuse existing primary keys after restart
- Appointment ID floor is **360000** (avoids collision with Staging external_app_id 350091)
- Init advances any legacy `next_appointment_id` (e.g. 350091) to at least 360000 without truncating tables
- Do not use MedicApp Staging/Production databases as mock storage

## Legacy RPC

- `POST /api/v1/rpc` remains available for obsolete JSON-RPC demos
- Royal Medis REST work must not depend on RPC
