'use strict'

const { SEED_NEXT_APPOINTMENT_ID, SEED_NEXT_PATIENT_ID } = require('./constants')

/**
 * Volatile in-process store (default). Lost on every process restart.
 */
class MemoryStore {
  constructor() {
    this.mode = 'memory'
    this.durable = false
    this._resetUnlocked()
  }

  async init() {
    return this
  }

  async close() {
    return undefined
  }

  _resetUnlocked() {
    this.patients = new Map()
    this.appointments = new Map()
    this.takenSlots = new Set()
    this.nextPatientId = SEED_NEXT_PATIENT_ID
    this.nextAppointmentId = SEED_NEXT_APPOINTMENT_ID
  }

  async reset() {
    this._resetUnlocked()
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
    return { ok: true, appointment: { ...created } }
  }

  async deleteAppointment(appointmentId) {
    const appt = this.appointments.get(appointmentId)
    if (!appt) return null
    const key = `${String(appt.PhysicianId)}|${String(appt.LocationId)}|${String(appt.AppointmentDate)}`
    this.takenSlots.delete(key)
    this.appointments.delete(appointmentId)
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
    }
  }
}

module.exports = { MemoryStore }
