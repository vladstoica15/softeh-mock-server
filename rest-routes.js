/**
 * Softeh Api Medis 1.0.0 — MVP REST routes (OpenAPI-shaped).
 *
 * MOCK ASSUMPTIONS (not Softeh production contracts):
 * - Cabinet: see MOCK_ASSUMPTIONS.md (default 1)
 * - Appointment Status: integer 1 = mock_created only
 * - SavePatient Data: { Id: number } is a mock convenience, not a confirmed vendor contract
 */

'use strict'

const {
  LOCATIONS,
  SPECIALTIES,
  PHYSICIANS,
  INVESTIGATIONS,
  BASE_INTERVALS,
  getDefaultIntervalDate,
} = require('./fixtures')
const { createStore, MemoryStore } = require('./store')

/** @type {import('./store/memory-store').MemoryStore | import('./store/file-store').FileStore | import('./store/postgres-store').PostgresStore | null} */
let store = new MemoryStore()

const MOCK_DEFAULT_CABINET = Number(process.env.MEDIS_MOCK_DEFAULT_CABINET || 1)
/** MOCK ASSUMPTION — not Medis production semantics */
const MOCK_STATUS_CREATED = Number(process.env.MEDIS_MOCK_STATUS_CREATED || 1)

function toInt(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function slotKey(physicianId, locationId, dateStart) {
  return `${String(physicianId)}|${String(locationId)}|${String(dateStart)}`
}

function buildDateStart(dateYmd, timeHms) {
  // OpenAPI uses date-time; mock uses local wall time without TZ suffix for determinism.
  return `${dateYmd}T${timeHms}`
}

function getStore() {
  if (!store) {
    throw new Error('Medis mock REST store is not initialized.')
  }
  return store
}

/**
 * Replace the active store (durable modes). Fail-closed — never swap to memory on error.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {{ Pool?: unknown }} [deps]
 */
async function initRestStore(env = process.env, deps = {}) {
  const next = await createStore(env, deps)
  if (store && store !== next && typeof store.close === 'function') {
    try {
      await store.close()
    } catch {
      // ignore close errors during swap
    }
  }
  store = next
  return store
}

async function listIntervals(filters) {
  const specialtyId = String(filters.SpecialtyId)
  const physicianFilter = filters.PhysicianId != null ? String(filters.PhysicianId) : null
  const locationFilter = filters.LocationId != null ? String(filters.LocationId) : null
  const active = getStore()

  const physicians = PHYSICIANS.filter((p) => {
    if (physicianFilter && p.Id !== physicianFilter) return false
    return p.Specialities.some((s) => s.Id === specialtyId)
  })

  /** @type {Array<object>} */
  const out = []
  for (const physician of physicians) {
    const locationId = locationFilter || (physician.Id === '410' ? '10' : '9')
    if (locationFilter && locationId !== locationFilter) continue

    const intervalDate = getDefaultIntervalDate()
    for (const row of BASE_INTERVALS) {
      const dateStart = buildDateStart(intervalDate, row.time)
      const key = slotKey(physician.Id, locationId, dateStart)
      if (await active.hasTakenSlot(key)) continue
      out.push({
        PhysicianId: physician.Id,
        LocationId: locationId,
        SpecialtyId: specialtyId,
        DateStart: dateStart,
        Duration: row.duration,
      })
    }
  }
  return out
}

function maybeForceError(req, res) {
  const force = req.get('X-Mock-Force-Error')
  if (!force) return false
  if (force === '500') {
    res.status(500).json({ message: 'Mock forced server error.', returnValue: 500 })
    return true
  }
  if (force === '503') {
    res.status(503).json({ message: 'Mock forced unavailable.', returnValue: 503 })
    return true
  }
  if (force === '400') {
    res.status(400).json({ message: 'Mock forced bad request.', returnValue: 400 })
    return true
  }
  return false
}

function maybeForceTimeout(req, res, next) {
  const ms = Number(req.get('X-Mock-Force-Timeout-Ms') || 0)
  if (!Number.isFinite(ms) || ms <= 0) return next()
  // Hold the socket open; tests abort the client. Do not call next().
  const timer = setTimeout(() => {
    if (!res.headersSent) {
      res.status(504).json({ message: 'Mock forced timeout.', returnValue: 504 })
    }
  }, ms)
  req.on('close', () => clearTimeout(timer))
}

function withMockHooks(handler) {
  return (req, res) => {
    maybeForceTimeout(req, res, () => {
      if (maybeForceError(req, res)) return
      Promise.resolve()
        .then(() => handler(req, res))
        .catch((err) => {
          console.error('[medis-mock] handler error', err && err.message ? err.message : err)
          if (!res.headersSent) {
            res.status(500).json({ message: 'Mock internal error.', returnValue: 500 })
          }
        })
    })
  }
}

function mountRestRoutes(app) {
  const base = '/api/v1'

  app.get(
    `${base}/Noms/GetLocations`,
    withMockHooks((_req, res) => {
      res.status(200).json([...LOCATIONS])
    }),
  )

  app.get(
    `${base}/Noms/GetSpecialties`,
    withMockHooks((_req, res) => {
      res.status(200).json([...SPECIALTIES])
    }),
  )

  app.get(
    `${base}/Physician/GetPhysicians`,
    withMockHooks((_req, res) => {
      res.status(200).json({
        Physicians: PHYSICIANS.map((p) => ({
          Id: p.Id,
          FirstName: p.FirstName,
          LastName: p.LastName,
          Specialities: p.Specialities.map((s) => ({ Id: s.Id, Name: s.Name })),
        })),
      })
    }),
  )

  app.get(
    `${base}/Noms/GetInvestigations`,
    withMockHooks((_req, res) => {
      res.status(200).json(INVESTIGATIONS.map((row) => ({ ...row })))
    }),
  )

  app.post(
    `${base}/Appointments/GetIntervals`,
    withMockHooks(async (req, res) => {
      const body = req.body || {}
      if (body.SpecialtyId == null || body.SpecialtyId === '') {
        return res.status(400).json({ message: 'SpecialtyId is required.', returnValue: 400 })
      }
      if (!Array.isArray(body.ServiceIds) || body.ServiceIds.length === 0) {
        return res.status(400).json({ message: 'ServiceIds is required.', returnValue: 400 })
      }
      if (!body.StartDate) {
        return res.status(400).json({ message: 'StartDate is required.', returnValue: 400 })
      }

      if (req.get('X-Mock-Empty-Intervals') === '1' || body.ServiceIds.map(String).includes('empty')) {
        return res.status(404).json({
          message: 'No intervals found for the given criteria',
          returnValue: 404,
        })
      }

      const intervals = await listIntervals({
        SpecialtyId: body.SpecialtyId,
        ServiceIds: body.ServiceIds,
        StartDate: body.StartDate,
        EndDate: body.EndDate,
        PhysicianId: body.PhysicianId,
        LocationId: body.LocationId,
        CityId: body.CityId,
      })

      if (intervals.length === 0) {
        return res.status(404).json({
          message: 'No intervals found for the given criteria',
          returnValue: 404,
        })
      }

      return res.status(200).json(intervals)
    }),
  )

  app.post(
    `${base}/Patient/SavePatient`,
    withMockHooks(async (req, res) => {
      const body = req.body || {}
      const required = ['FirstName', 'LastName', 'Email', 'Phone', 'Birthdate']
      for (const key of required) {
        if (body[key] == null || String(body[key]).trim() === '') {
          return res.status(400).json({
            Code: 'VALIDATION',
            Message: `Missing required field: ${key}`,
            Data: null,
          })
        }
      }

      const record = await getStore().savePatient({
        FirstName: String(body.FirstName).trim(),
        LastName: String(body.LastName).trim(),
        Email: String(body.Email).trim(),
        Phone: String(body.Phone).trim(),
        Birthdate: body.Birthdate,
        CNP: body.CNP ?? null,
        Gender: body.Gender ?? null,
      })

      // MOCK ASSUMPTION: OpenAPI documents WebResponseSuccess with nullable Data;
      // PatientId placement is not confirmed by Softeh. Mock returns Data.Id for local tests.
      return res.status(200).json({
        Code: 'OK',
        Message: 'Patient record saved successfully (mock).',
        Data: { Id: record.Id },
      })
    }),
  )

  app.post(
    `${base}/Appointments/CreateAppointment`,
    withMockHooks(async (req, res) => {
      const body = req.body || {}
      const patientId = toInt(body.PatientId)
      const physicianId = toInt(body.PhysicianId)
      const locationId = toInt(body.LocationId)
      const cabinet = toInt(body.Cabinet)
      const dateStart = body.DateStart
      const serviceIds = Array.isArray(body.ServiceIds) ? body.ServiceIds.map(toInt) : null

      if (
        patientId == null ||
        physicianId == null ||
        locationId == null ||
        cabinet == null ||
        !dateStart ||
        !serviceIds ||
        serviceIds.some((x) => x == null)
      ) {
        return res.status(400).json({
          message:
            'PatientId, PhysicianId, LocationId, DateStart, Cabinet, and ServiceIds are required.',
          returnValue: 400,
        })
      }

      if (!(await getStore().hasPatient(patientId))) {
        return res.status(400).json({
          message: 'Unknown PatientId. Call /Patient/SavePatient first (mock).',
          returnValue: 400,
        })
      }

      if (cabinet !== MOCK_DEFAULT_CABINET) {
        return res.status(400).json({
          message: `Mock Cabinet mismatch. Use Cabinet=${MOCK_DEFAULT_CABINET} (MOCK ASSUMPTION).`,
          returnValue: 400,
        })
      }

      const physician = PHYSICIANS.find((p) => p.Id === String(physicianId))
      if (!physician) {
        return res.status(400).json({ message: 'Unknown PhysicianId.', returnValue: 400 })
      }

      const available = await listIntervals({
        SpecialtyId: body.SpecialtyId != null ? String(body.SpecialtyId) : physician.Specialities[0].Id,
        ServiceIds: serviceIds.map(String),
        StartDate: dateStart,
        PhysicianId: String(physicianId),
        LocationId: String(locationId),
      })
      const match = available.find((row) => row.DateStart === dateStart)
      if (!match) {
        return res.status(409).json({
          message: 'Selected interval is unavailable or already taken (mock).',
          returnValue: 409,
        })
      }

      const key = slotKey(physicianId, locationId, dateStart)
      const duration = toInt(body.Duration) ?? match.Duration
      const specialtyId = toInt(body.SpecialtyId) ?? toInt(match.SpecialtyId)
      const fields = {
        PatientId: patientId,
        PhysicianId: physicianId,
        LocationId: locationId,
        SpecialtyId: specialtyId,
        AppointmentDate: dateStart,
        Duration: duration,
        Status: MOCK_STATUS_CREATED,
        Reason: body.Reason ?? null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: body.AuthorizationId ?? null,
        Cabinet: cabinet,
        ServiceIds: serviceIds,
      }

      const created = await getStore().createAppointment(fields, key)
      if (!created.ok) {
        return res.status(409).json({
          message: 'Selected interval is unavailable or already taken (mock).',
          returnValue: 409,
        })
      }

      const appt = created.appointment
      return res.status(200).json({
        Id: appt.Id,
        PatientId: appt.PatientId,
        PhysicianId: appt.PhysicianId,
        LocationId: appt.LocationId,
        SpecialtyId: appt.SpecialtyId,
        AppointmentDate: appt.AppointmentDate,
        Duration: appt.Duration,
        Status: appt.Status,
        Reason: appt.Reason,
        CreatedDate: appt.CreatedDate,
        AuthorizationId: appt.AuthorizationId,
      })
    }),
  )

  app.get(
    `${base}/Appointments/GetAppointmentById`,
    withMockHooks(async (req, res) => {
      const id = String(req.query.id || '').trim()
      if (!id) {
        return res.status(400).json({ message: 'Query parameter id is required.', returnValue: 400 })
      }
      const numericId = toInt(id)
      const appt = numericId != null ? await getStore().getAppointment(numericId) : null
      if (!appt) {
        return res.status(404).json({ message: 'Appointment not found.', returnValue: 404 })
      }

      const patient = await getStore().getPatient(appt.PatientId)
      const physician = PHYSICIANS.find((p) => p.Id === String(appt.PhysicianId))
      const location = LOCATIONS.find((l) => l.Id === String(appt.LocationId))
      const specialty = SPECIALTIES.find((s) => s.Id === String(appt.SpecialtyId))

      return res.status(200).json({
        Id: String(appt.Id),
        Patient: {
          Id: String(appt.PatientId),
          Name: patient ? `${patient.LastName} ${patient.FirstName}` : '',
        },
        Date: appt.AppointmentDate,
        Physician: {
          Id: String(appt.PhysicianId),
          Name: physician ? `${physician.LastName} ${physician.FirstName}` : '',
        },
        Specialty: specialty
          ? { Id: specialty.Id, Name: specialty.Name }
          : { Id: String(appt.SpecialtyId), Name: '' },
        Location: location
          ? { Id: location.Id, Name: location.Name, Address: '', Coordinates: null }
          : { Id: String(appt.LocationId), Name: '', Address: '', Coordinates: null },
        Status: appt.Status,
        Duration: appt.Duration,
        Services: (appt.ServiceIds || []).map((sid) => ({ Id: String(sid) })),
        MockCabinet: appt.Cabinet,
      })
    }),
  )

  app.post(
    `${base}/Appointments/CancelAppointment`,
    withMockHooks(async (req, res) => {
      const appointmentId = toInt(req.body?.AppointmentId)
      if (appointmentId == null) {
        return res.status(400).json({
          Code: 'VALIDATION',
          Message: 'AppointmentId is required.',
          Data: null,
        })
      }
      const appt = await getStore().deleteAppointment(appointmentId)
      if (!appt) {
        return res.status(404).json({
          Code: 'NOT_FOUND',
          Message: 'Appointment not found.',
          Data: null,
        })
      }

      return res.status(200).json({
        Code: 'OK',
        Message: 'Appointment cancelled successfully (mock).',
        Data: null,
      })
    }),
  )
}

/** Test helpers — reset mutable state between offline tests. */
async function __resetMockState() {
  await getStore().reset()
}

async function __getMockMeta() {
  const meta = await Promise.resolve(getStore().getMeta())
  return {
    MOCK_DEFAULT_CABINET,
    MOCK_STATUS_CREATED,
    ...meta,
  }
}

module.exports = {
  mountRestRoutes,
  initRestStore,
  getStore,
  __resetMockState,
  __getMockMeta,
  MOCK_DEFAULT_CABINET,
  MOCK_STATUS_CREATED,
}
