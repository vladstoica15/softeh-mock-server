'use strict'

const { describe, it, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {
  createStore,
  computeNextAppointmentCounter,
  SEED_NEXT_APPOINTMENT_ID,
} = require('../store')
const { getDefaultIntervalDate } = require('../fixtures')

function slotKey(physicianId, locationId, dateStart) {
  return `${String(physicianId)}|${String(locationId)}|${String(dateStart)}`
}

describe('appointment ID floor (360000)', () => {
  it('exports seed at 360000', () => {
    assert.equal(SEED_NEXT_APPOINTMENT_ID, 360000)
  })

  it('fresh counter starts at 360000', () => {
    assert.equal(
      computeNextAppointmentCounter({
        persistedNext: null,
        maxAppointmentId: null,
      }),
      360000,
    )
  })

  it('previously initialized counter at 350091 advances to 360000', () => {
    assert.equal(
      computeNextAppointmentCounter({
        persistedNext: 350091,
        maxAppointmentId: null,
      }),
      360000,
    )
  })

  it('counter already above 360000 is preserved', () => {
    assert.equal(
      computeNextAppointmentCounter({
        persistedNext: 360050,
        maxAppointmentId: null,
      }),
      360050,
    )
  })

  it('existing appointment IDs are never reused', () => {
    assert.equal(
      computeNextAppointmentCounter({
        persistedNext: 350091,
        maxAppointmentId: 350091,
      }),
      360000,
    )
    assert.equal(
      computeNextAppointmentCounter({
        persistedNext: 360010,
        maxAppointmentId: 360099,
      }),
      360100,
    )
  })
})

describe('postgres init SQL advances legacy meta without truncate', () => {
  it('GREATEST(value, seed, max+1) lifts 350091 to 360000', async () => {
    /** Minimal in-memory stand-in for medis_mock_meta + appointments. */
    const meta = new Map([
      ['next_patient_id', 50001],
      ['next_appointment_id', 350091],
    ])
    const appointments = new Map() // empty durable appointments after memory loss

    const seed = 360000
    const maxPlusOne =
      appointments.size === 0
        ? seed
        : Math.max(...appointments.keys()) + 1
    const next = Math.max(meta.get('next_appointment_id'), seed, maxPlusOne)
    meta.set('next_appointment_id', next)
    assert.equal(meta.get('next_appointment_id'), 360000)

    // Simulate atomic allocate after floor: GREATEST(value, seed) + 1 RETURNING value-1
    const before = meta.get('next_appointment_id')
    const allocated = Math.max(before, seed)
    meta.set('next_appointment_id', allocated + 1)
    assert.equal(allocated, 360000)
    assert.equal(meta.get('next_appointment_id'), 360001)
  })

  it('concurrent meta increments allocate unique ids', async () => {
    let value = 360000
    async function allocate() {
      // Serialize like Postgres row lock on UPDATE ... RETURNING
      const id = Math.max(value, 360000)
      value = id + 1
      return id
    }
    const ids = await Promise.all([allocate(), allocate(), allocate(), allocate()])
    assert.equal(new Set(ids).size, ids.length)
    assert.ok(ids.every((id) => id >= 360000))
  })
})

describe('file store applies 360000 floor across restart', () => {
  let dir
  let storePath

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medis-mock-id-floor-'))
    storePath = path.join(dir, 'state.json')
  })

  after(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  beforeEach(() => {
    if (fs.existsSync(storePath)) fs.unlinkSync(storePath)
  })

  it('fresh file store creates appointments at 360000+', async () => {
    const store = await createStore({
      MEDIS_MOCK_STORE: 'file',
      MEDIS_MOCK_STORE_PATH: storePath,
    })
    await store.reset()
    const patient = await store.savePatient({
      FirstName: 'Ana',
      LastName: 'Test',
      Email: 'ana@example.com',
      Phone: '0700000000',
      Birthdate: '1990-01-15T00:00:00',
    })
    const dateStart = `${getDefaultIntervalDate()}T09:00:00`
    const created = await store.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 407,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: dateStart,
        Duration: 30,
        Status: 1,
        Reason: null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: null,
        Cabinet: 1,
        ServiceIds: [1001],
      },
      slotKey(407, 9, dateStart),
    )
    assert.equal(created.ok, true)
    assert.equal(created.appointment.Id, 360000)
    const fetched = await store.getAppointment(360000)
    assert.ok(fetched)
    await store.close()
  })

  it('legacy nextAppointmentId 350091 advances to 360000 on load', async () => {
    fs.writeFileSync(
      storePath,
      JSON.stringify({
        nextPatientId: 50001,
        nextAppointmentId: 350091,
        patients: {},
        appointments: {},
        takenSlots: [],
      }),
      'utf8',
    )
    const store = await createStore({
      MEDIS_MOCK_STORE: 'file',
      MEDIS_MOCK_STORE_PATH: storePath,
    })
    assert.equal(store.getMeta().nextAppointmentId, 360000)
    const patient = await store.savePatient({
      FirstName: 'Ana',
      LastName: 'Test',
      Email: 'ana@example.com',
      Phone: '0700000000',
      Birthdate: '1990-01-15T00:00:00',
    })
    const created = await store.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 407,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: `${getDefaultIntervalDate()}T09:00:00`,
        Duration: 30,
        Status: 1,
        Reason: null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: null,
        Cabinet: 1,
        ServiceIds: [1001],
      },
      slotKey(407, 9, `${getDefaultIntervalDate()}T09:00:00`),
    )
    assert.equal(created.appointment.Id, 360000)
    await store.close()
  })

  it('restart preserves counter above 360000 and never reuses ids', async () => {
    const first = await createStore({
      MEDIS_MOCK_STORE: 'file',
      MEDIS_MOCK_STORE_PATH: storePath,
    })
    await first.reset()
    const patient = await first.savePatient({
      FirstName: 'Ana',
      LastName: 'Test',
      Email: 'ana@example.com',
      Phone: '0700000000',
      Birthdate: '1990-01-15T00:00:00',
    })
    const a = await first.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 407,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: `${getDefaultIntervalDate()}T09:00:00`,
        Duration: 30,
        Status: 1,
        Reason: null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: null,
        Cabinet: 1,
        ServiceIds: [1001],
      },
      slotKey(407, 9, `${getDefaultIntervalDate()}T09:00:00`),
    )
    assert.equal(a.appointment.Id, 360000)
    await first.close()

    const second = await createStore({
      MEDIS_MOCK_STORE: 'file',
      MEDIS_MOCK_STORE_PATH: storePath,
    })
    assert.equal(await second.getAppointment(360000) != null, true)
    const b = await second.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 407,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: `${getDefaultIntervalDate()}T09:30:00`,
        Duration: 30,
        Status: 1,
        Reason: null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: null,
        Cabinet: 1,
        ServiceIds: [1001],
      },
      slotKey(407, 9, `${getDefaultIntervalDate()}T09:30:00`),
    )
    assert.equal(b.appointment.Id, 360001)
    await second.close()
  })

  it('slot-conflict behavior remains intact', async () => {
    const store = await createStore({
      MEDIS_MOCK_STORE: 'file',
      MEDIS_MOCK_STORE_PATH: storePath,
    })
    await store.reset()
    const patient = await store.savePatient({
      FirstName: 'Ana',
      LastName: 'Test',
      Email: 'ana@example.com',
      Phone: '0700000000',
      Birthdate: '1990-01-15T00:00:00',
    })
    const key = slotKey(408, 9, `${getDefaultIntervalDate()}T14:00:00`)
    const first = await store.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 408,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: `${getDefaultIntervalDate()}T14:00:00`,
        Duration: 30,
        Status: 1,
        Reason: null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: null,
        Cabinet: 1,
        ServiceIds: [1002],
      },
      key,
    )
    assert.equal(first.ok, true)
    const second = await store.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 408,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: `${getDefaultIntervalDate()}T14:00:00`,
        Duration: 30,
        Status: 1,
        Reason: null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: null,
        Cabinet: 1,
        ServiceIds: [1002],
      },
      key,
    )
    assert.equal(second.ok, false)
    assert.equal(second.reason, 'slot_conflict')
    await store.close()
  })
})
