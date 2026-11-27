'use strict'

const fs = require('node:fs')
const path = require('node:path')
const {
  SEED_NEXT_APPOINTMENT_ID,
  SEED_NEXT_PATIENT_ID,
  computeNextAppointmentCounter,
} = require('./constants')

/**
 * JSON file-backed store for offline durability tests / explicit local use.
 *
 * NOT durable on Render free/ephemeral disks — use postgres for hosted UAT.
 */
class FileStore {
  /**
   * @param {string} filePath absolute or relative JSON path
   */
  constructor(filePath) {
    this.mode = 'file'
    this.durable = true
    this.filePath = path.resolve(filePath)
    this.patients = new Map()
    this.appointments = new Map()
    this.takenSlots = new Set()
    this.nextPatientId = SEED_NEXT_PATIENT_ID
    this.nextAppointmentId = SEED_NEXT_APPOINTMENT_ID
  }

  async init() {
    const dir = path.dirname(this.filePath)
    fs.mkdirSync(dir, { recursive: true })
    if (!fs.existsSync(this.filePath)) {
      await this._persist()
      return this
    }
    let raw
    try {
      raw = fs.readFileSync(this.filePath, 'utf8')
    } catch (err) {
      const error = new Error(
        `MEDIS_MOCK_STORE=file is enabled but state file is unreadable: ${this.filePath}`,
      )
      error.cause = err
      throw error
    }
    let parsed
    try {
      parsed = JSON.parse(raw || '{}')
    } catch (err) {
      const error = new Error(
        `MEDIS_MOCK_STORE=file is enabled but state file is corrupt JSON: ${this.filePath}`,
      )
      error.cause = err
      throw error
    }
    this._loadSnapshot(parsed)
    return this
  }

  async close() {
    return undefined
  }

  _loadSnapshot(parsed) {
    this.patients = new Map()
    this.appointments = new Map()
    this.takenSlots = new Set()
    for (const [k, v] of Object.entries(parsed.patients || {})) {
      this.patients.set(Number(k), v)
    }
    for (const [k, v] of Object.entries(parsed.appointments || {})) {
      this.appointments.set(Number(k), v)
    }
    for (const key of parsed.takenSlots || []) {
      this.takenSlots.add(String(key))
    }
    const maxPatient = [...this.patients.keys()].reduce((m, id) => Math.max(m, id), 0)
    const maxAppt = [...this.appointments.keys()].reduce((m, id) => Math.max(m, id), 0)
    this.nextPatientId = Math.max(
      Number(parsed.nextPatientId) || SEED_NEXT_PATIENT_ID,
      maxPatient + 1,
      SEED_NEXT_PATIENT_ID,
    )
    this.nextAppointmentId = computeNextAppointmentCounter({
      persistedNext: parsed.nextAppointmentId,
      maxAppointmentId: maxAppt > 0 ? maxAppt : null,
      seed: SEED_NEXT_APPOINTMENT_ID,
    })
  }

  _snapshot() {
    return {
      nextPatientId: this.nextPatientId,
      nextAppointmentId: this.nextAppointmentId,
      patients: Object.fromEntries(this.patients),
      appointments: Object.fromEntries(this.appointments),
      takenSlots: [...this.takenSlots],
    }
  }

  async _persist() {
    const tmp = `${this.filePath}.${process.pid}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify(this._snapshot(), null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, this.filePath)
  }

  async reset() {
    this.patients = new Map()
    this.appointments = new Map()
    this.takenSlots = new Set()
    this.nextPatientId = SEED_NEXT_PATIENT_ID
    this.nextAppointmentId = SEED_NEXT_APPOINTMENT_ID
    await this._persist()
  }

  async hasPatient(id) {
    return this.patients.has(id)
  }

  async getPatient(id) {
    const row = this.patients.get(id)
    return row ? { ...row } : null
  }

  async savePatient(fields) {
    const id = this.nextPatientId++
    const record = { Id: id, ...fields }
    this.patients.set(id, record)
    await this._persist()
    return { ...record }
  }

  async hasTakenSlot(key) {
    return this.takenSlots.has(key)
  }

  async getAppointment(id) {
    const row = this.appointments.get(id)
    return row ? { ...row } : null
  }

  async createAppointment(fields, slotKey) {
    if (this.takenSlots.has(slotKey)) {
      return { ok: false, reason: 'slot_conflict' }
    }
    const id = this.nextAppointmentId++
    const created = { Id: id, ...fields }
    this.takenSlots.add(slotKey)
    this.appointments.set(id, created)
    await this._persist()
    return { ok: true, appointment: { ...created } }
  }

  async deleteAppointment(appointmentId) {
    const appt = this.appointments.get(appointmentId)
    if (!appt) return null
    const key = `${String(appt.PhysicianId)}|${String(appt.LocationId)}|${String(appt.AppointmentDate)}`
    this.takenSlots.delete(key)
    this.appointments.delete(appointmentId)
    await this._persist()
    return { ...appt }
  }

  getMeta() {
    return {
      mode: this.mode,
      durable: this.durable,
      patientCount: this.patients.size,
      appointmentCount: this.appointments.size,
      nextAppointmentId: this.nextAppointmentId,
      nextPatientId: this.nextPatientId,
      filePath: this.filePath,
    }
  }
}

module.exports = { FileStore }
