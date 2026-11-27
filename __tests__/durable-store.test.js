'use strict'

const { describe, it, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createStore, resolveStoreMode } = require('../store')
const { SEED_NEXT_APPOINTMENT_ID } = require('../store/constants')
const { getDefaultIntervalDate } = require('../fixtures')

function slotKey(physicianId, locationId, dateStart) {
  return `${String(physicianId)}|${String(locationId)}|${String(dateStart)}`
}

describe('store mode resolution (fail-closed)', () => {
  it('defaults to memory', () => {
    assert.equal(resolveStoreMode({}), 'memory')
    assert.equal(resolveStoreMode({ MEDIS_MOCK_STORE: '' }), 'memory')
  })

  it('rejects unknown modes', () => {
    assert.throws(() => resolveStoreMode({ MEDIS_MOCK_STORE: 'redis' }), /Unsupported MEDIS_MOCK_STORE/)
  })

  it('fails clearly when postgres mode lacks a database URL', async () => {
    await assert.rejects(
      () => createStore({ MEDIS_MOCK_STORE: 'postgres' }),
      (err) => {
        assert.match(String(err.message), /MEDIS_MOCK_DURABLE_DATABASE_URL/)
        assert.match(String(err.message), /Refusing to start with volatile memory/)
        return true
      },
    )
  })

  it('fails clearly when file mode lacks a path', async () => {
    await assert.rejects(
      () => createStore({ MEDIS_MOCK_STORE: 'file' }),
      (err) => {
        assert.match(String(err.message), /MEDIS_MOCK_STORE_PATH/)
        assert.match(String(err.message), /Refusing to start with volatile memory/)
        return true
      },
    )
  })

  it('fails clearly when postgres backend cannot connect', async () => {
    class FakePool {
      constructor() {
        this.query = async () => {
          throw new Error('connection refused (synthetic)')
        }
        this.end = async () => undefined
      }
    }
    await assert.rejects(
      () =>
        createStore(
          {
            MEDIS_MOCK_STORE: 'postgres',
            MEDIS_MOCK_DURABLE_DATABASE_URL: 'postgres://user:pass@127.0.0.1:1/none',
          },
          { Pool: FakePool },
        ),
      (err) => {
        assert.match(String(err.message), /Refusing to start with volatile memory/)
        return true
      },
    )
  })
})

describe('file-backed durability across simulated restart', () => {
  let dir
  let storePath

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medis-mock-durable-'))
    storePath = path.join(dir, 'state.json')
  })

  after(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  beforeEach(async () => {
    if (fs.existsSync(storePath)) fs.unlinkSync(storePath)
  })

  it('CreateAppointment returns an id and GetAppointmentById retrieves it', async () => {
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
    const key = slotKey(407, 9, dateStart)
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
      key,
    )
    assert.equal(created.ok, true)
    assert.equal(typeof created.appointment.Id, 'number')
    assert.equal(created.appointment.Id, SEED_NEXT_APPOINTMENT_ID)

    const fetched = await store.getAppointment(created.appointment.Id)
    assert.ok(fetched)
    assert.equal(fetched.Id, created.appointment.Id)
    await store.close()
  })

  it('appointment remains retrievable after simulated process restart; IDs are not reused', async () => {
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
    const dateStart = `${getDefaultIntervalDate()}T09:00:00`
    const created = await first.createAppointment(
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
    const firstId = created.appointment.Id
    await first.close()

    // Simulated restart: new process / new store instance, same durable file.
    const second = await createStore({
      MEDIS_MOCK_STORE: 'file',
      MEDIS_MOCK_STORE_PATH: storePath,
    })
    const fetched = await second.getAppointment(firstId)
    assert.ok(fetched)
    assert.equal(fetched.Id, firstId)
    assert.equal(await second.hasTakenSlot(slotKey(407, 9, dateStart)), true)

    const dateStart2 = `${getDefaultIntervalDate()}T09:30:00`
    const again = await second.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 407,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: dateStart2,
        Duration: 30,
        Status: 1,
        Reason: null,
        CreatedDate: new Date().toISOString(),
        AuthorizationId: null,
        Cabinet: 1,
        ServiceIds: [1001],
      },
      slotKey(407, 9, dateStart2),
    )
    assert.equal(again.ok, true)
    assert.ok(again.appointment.Id > firstId)
    assert.notEqual(again.appointment.Id, firstId)
    await second.close()
  })

  it('previously booked slots remain protected after restart', async () => {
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
    const dateStart = `${getDefaultIntervalDate()}T14:00:00`
    const key = slotKey(408, 9, dateStart)
    const created = await first.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 408,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: dateStart,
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
    assert.equal(created.ok, true)
    await first.close()

    const second = await createStore({
      MEDIS_MOCK_STORE: 'file',
      MEDIS_MOCK_STORE_PATH: storePath,
    })
    const conflict = await second.createAppointment(
      {
        PatientId: patient.Id,
        PhysicianId: 408,
        LocationId: 9,
        SpecialtyId: 46,
        AppointmentDate: dateStart,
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
    assert.equal(conflict.ok, false)
    assert.equal(conflict.reason, 'slot_conflict')
    await second.close()
  })
})
