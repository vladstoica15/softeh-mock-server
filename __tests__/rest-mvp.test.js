'use strict'

const { describe, it, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const { app } = require('../server')
const { MOCK_ACCESS_TOKEN } = require('../rest-auth')
const { getDefaultIntervalDate } = require('../fixtures')
const {
  __resetMockState,
  MOCK_DEFAULT_CABINET,
  MOCK_STATUS_CREATED,
} = require('../rest-routes')

let server
let baseUrl

/** OpenAPI-shaped StartDate for the mock's deterministic future day. */
function mockStartDate() {
  return `${getDefaultIntervalDate()}T00:00:00`
}

function headers(extra = {}) {
  return {
    'Content-Type': 'application/json',
    AccessToken: MOCK_ACCESS_TOKEN,
    ...extra,
  }
}

async function api(method, path, { body, headers: hdrs, signal } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: hdrs || headers(),
    body: body != null ? JSON.stringify(body) : undefined,
    signal,
  })
  const text = await res.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = { _raw: text }
  }
  return { status: res.status, json }
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  baseUrl = `http://127.0.0.1:${port}`
})

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()))
  })
})

beforeEach(async () => {
  await __resetMockState()
})

describe('AccessToken validation', () => {
  it('rejects missing AccessToken', async () => {
    const res = await api('GET', '/api/v1/Noms/GetLocations', {
      headers: { 'Content-Type': 'application/json' },
    })
    assert.equal(res.status, 401)
  })

  it('rejects invalid AccessToken', async () => {
    const res = await api('GET', '/api/v1/Noms/GetLocations', {
      headers: headers({ AccessToken: 'wrong-token' }),
    })
    assert.equal(res.status, 401)
  })
})

describe('Noms and physicians', () => {
  it('returns locations', async () => {
    const res = await api('GET', '/api/v1/Noms/GetLocations')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.json))
    assert.ok(res.json.some((l) => l.Id === '9'))
    assert.ok(res.json.every((l) => l.Id && l.Name))
  })

  it('returns specialties', async () => {
    const res = await api('GET', '/api/v1/Noms/GetSpecialties')
    assert.equal(res.status, 200)
    assert.ok(res.json.some((s) => s.Id === '46'))
  })

  it('returns physicians with specialities', async () => {
    const res = await api('GET', '/api/v1/Physician/GetPhysicians')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.json.Physicians))
    assert.equal(res.json.Physicians.length, 4)
    assert.ok(res.json.Physicians[0].FirstName)
    assert.ok(res.json.Physicians[0].Specialities[0].Id)
  })

  it('returns investigations with prices', async () => {
    const res = await api('GET', '/api/v1/Noms/GetInvestigations')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.json))
    assert.ok(res.json[0].Investigation.Id)
    assert.ok(res.json[0].Price.Amount > 0)
    assert.equal(res.json[0].Price.Currency, 'RON')
  })
})

describe('GetIntervals', () => {
  it('returns available intervals for specialty+services', async () => {
    const res = await api('POST', '/api/v1/Appointments/GetIntervals', {
      body: {
        SpecialtyId: '46',
        ServiceIds: ['1001'],
        StartDate: mockStartDate(),
        PhysicianId: '407',
        LocationId: '9',
      },
    })
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.json))
    assert.ok(res.json.length >= 1)
    assert.equal(res.json[0].PhysicianId, '407')
    assert.ok(res.json[0].DateStart)
    assert.ok(String(res.json[0].DateStart).startsWith(getDefaultIntervalDate()))
    assert.ok(res.json[0].Duration)
  })

  it('returns 404 when empty availability forced', async () => {
    const res = await api('POST', '/api/v1/Appointments/GetIntervals', {
      headers: headers({ 'X-Mock-Empty-Intervals': '1' }),
      body: {
        SpecialtyId: '46',
        ServiceIds: ['1001'],
        StartDate: mockStartDate(),
      },
    })
    assert.equal(res.status, 404)
    assert.equal(res.json.returnValue, 404)
  })

  it('validates required fields', async () => {
    const res = await api('POST', '/api/v1/Appointments/GetIntervals', {
      body: { SpecialtyId: '46' },
    })
    assert.equal(res.status, 400)
  })
})

describe('Patient + appointment lifecycle', () => {
  async function savePatient() {
    return api('POST', '/api/v1/Patient/SavePatient', {
      body: {
        FirstName: 'Ana',
        LastName: 'Test',
        Email: 'ana.test@example.com',
        Phone: '0700000000',
        Birthdate: '1990-01-15T00:00:00',
      },
    })
  }

  it('saves synthetic patient and returns mock Data.Id', async () => {
    const res = await savePatient()
    assert.equal(res.status, 200)
    assert.equal(res.json.Code, 'OK')
    // MOCK ASSUMPTION — not confirmed Softeh contract
    assert.equal(typeof res.json.Data.Id, 'number')
  })

  it('creates appointment and retrieves by id', async () => {
    const patient = await savePatient()
    const patientId = patient.json.Data.Id

    const intervals = await api('POST', '/api/v1/Appointments/GetIntervals', {
      body: {
        SpecialtyId: '46',
        ServiceIds: ['1001'],
        StartDate: mockStartDate(),
        PhysicianId: '407',
        LocationId: '9',
      },
    })
    const slot = intervals.json[0]
    assert.ok(String(slot.DateStart).startsWith(getDefaultIntervalDate()))

    const created = await api('POST', '/api/v1/Appointments/CreateAppointment', {
      body: {
        PatientId: patientId,
        PhysicianId: Number(slot.PhysicianId),
        LocationId: Number(slot.LocationId),
        DateStart: slot.DateStart,
        Cabinet: MOCK_DEFAULT_CABINET,
        SpecialtyId: Number(slot.SpecialtyId),
        Duration: slot.Duration,
        ServiceIds: [1001],
      },
    })

    assert.equal(created.status, 200)
    assert.equal(typeof created.json.Id, 'number')
    assert.equal(created.json.Status, MOCK_STATUS_CREATED)
    assert.equal(created.json.PatientId, patientId)
    assert.ok(String(created.json.AppointmentDate).startsWith(getDefaultIntervalDate()))

    const fetched = await api(
      'GET',
      `/api/v1/Appointments/GetAppointmentById?id=${created.json.Id}`,
    )
    assert.equal(fetched.status, 200)
    assert.equal(fetched.json.Id, String(created.json.Id))
    assert.equal(fetched.json.Physician.Id, '407')
    assert.ok(String(fetched.json.Date).startsWith(getDefaultIntervalDate()))
  })

  it('rejects duplicate/taken interval', async () => {
    const patient = await savePatient()
    const patientId = patient.json.Data.Id
    const intervals = await api('POST', '/api/v1/Appointments/GetIntervals', {
      body: {
        SpecialtyId: '46',
        ServiceIds: ['1001'],
        StartDate: mockStartDate(),
        PhysicianId: '407',
        LocationId: '9',
      },
    })
    const slot = intervals.json[0]
    const payload = {
      PatientId: patientId,
      PhysicianId: Number(slot.PhysicianId),
      LocationId: Number(slot.LocationId),
      DateStart: slot.DateStart,
      Cabinet: MOCK_DEFAULT_CABINET,
      ServiceIds: [1001],
    }

    const first = await api('POST', '/api/v1/Appointments/CreateAppointment', { body: payload })
    assert.equal(first.status, 200)

    const second = await api('POST', '/api/v1/Appointments/CreateAppointment', { body: payload })
    assert.equal(second.status, 409)
  })

  it('cancels appointment and frees interval', async () => {
    const patient = await savePatient()
    const intervals = await api('POST', '/api/v1/Appointments/GetIntervals', {
      body: {
        SpecialtyId: '46',
        ServiceIds: ['1001'],
        StartDate: mockStartDate(),
        PhysicianId: '407',
        LocationId: '9',
      },
    })
    const slot = intervals.json[0]
    const created = await api('POST', '/api/v1/Appointments/CreateAppointment', {
      body: {
        PatientId: patient.json.Data.Id,
        PhysicianId: Number(slot.PhysicianId),
        LocationId: Number(slot.LocationId),
        DateStart: slot.DateStart,
        Cabinet: MOCK_DEFAULT_CABINET,
        ServiceIds: [1001],
      },
    })
    const cancel = await api('POST', '/api/v1/Appointments/CancelAppointment', {
      body: { AppointmentId: created.json.Id },
    })
    assert.equal(cancel.status, 200)

    const again = await api('POST', '/api/v1/Appointments/CreateAppointment', {
      body: {
        PatientId: patient.json.Data.Id,
        PhysicianId: Number(slot.PhysicianId),
        LocationId: Number(slot.LocationId),
        DateStart: slot.DateStart,
        Cabinet: MOCK_DEFAULT_CABINET,
        ServiceIds: [1001],
      },
    })
    assert.equal(again.status, 200)
  })
})

describe('Error and timeout simulation', () => {
  it('forces 500 via header', async () => {
    const res = await api('GET', '/api/v1/Noms/GetLocations', {
      headers: headers({ 'X-Mock-Force-Error': '500' }),
    })
    assert.equal(res.status, 500)
  })

  it('simulates timeout with client abort', async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 80)
    let aborted = false
    try {
      await api('GET', '/api/v1/Noms/GetLocations', {
        headers: headers({ 'X-Mock-Force-Timeout-Ms': '5000' }),
        signal: controller.signal,
      })
    } catch (err) {
      aborted = err.name === 'AbortError' || String(err).includes('aborted')
    } finally {
      clearTimeout(timer)
    }
    assert.equal(aborted, true)
  })
})

describe('Legacy RPC preserved', () => {
  it('still serves JSON-RPC getToken without AccessToken header', async () => {
    const res = await fetch(`${baseUrl}/api/v1/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        application: 'medisws',
        user: 'medisws',
        password: 'demo',
      }),
    })
    assert.equal(res.status, 200)
    const json = await res.json()
    assert.ok(json.token)
  })
})
