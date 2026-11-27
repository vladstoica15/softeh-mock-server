'use strict'

const { SEED_NEXT_APPOINTMENT_ID, SEED_NEXT_PATIENT_ID } = require('./constants')

/**
 * Render-compatible durable store via managed Postgres.
 * Requires `pg` and MEDIS_MOCK_DURABLE_DATABASE_URL.
 */
class PostgresStore {
  /**
   * @param {string} connectionString
   * @param {{ Pool?: typeof import('pg').Pool }} [deps]
   */
  constructor(connectionString, deps = {}) {
    this.mode = 'postgres'
    this.durable = true
    this.connectionString = connectionString
    this._Pool = deps.Pool || null
    this.pool = null
  }

  _requirePool() {
    if (this._Pool) return this._Pool
    try {
      // Lazy require so memory/file modes do not need pg installed for unit tests that skip postgres.
      // eslint-disable-next-line global-require
      this._Pool = require('pg').Pool
      return this._Pool
    } catch (err) {
      const error = new Error(
        'MEDIS_MOCK_STORE=postgres requires the "pg" package. Run npm install (pg is a dependency).',
      )
      error.cause = err
      throw error
    }
  }

  async init() {
    const Pool = this._requirePool()
    try {
      this.pool = new Pool({
        connectionString: this.connectionString,
        // Fail fast when the durable backend is unavailable.
        connectionTimeoutMillis: 10_000,
        max: 4,
      })
      await this.pool.query('SELECT 1')
    } catch (err) {
      const error = new Error(
        'MEDIS_MOCK_STORE=postgres is enabled but the durable database is unreachable. Refusing to start with volatile memory.',
      )
      error.cause = err
      throw error
    }

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS medis_mock_meta (
        key TEXT PRIMARY KEY,
        value BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS medis_mock_patients (
        id BIGINT PRIMARY KEY,
        payload JSONB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS medis_mock_appointments (
        id BIGINT PRIMARY KEY,
        payload JSONB NOT NULL,
        slot_key TEXT NOT NULL UNIQUE
      );
    `)

    await this.pool.query(
      `INSERT INTO medis_mock_meta(key, value) VALUES ('next_patient_id', $1)
       ON CONFLICT (key) DO NOTHING`,
      [SEED_NEXT_PATIENT_ID],
    )
    await this.pool.query(
      `INSERT INTO medis_mock_meta(key, value) VALUES ('next_appointment_id', $1)
       ON CONFLICT (key) DO NOTHING`,
      [SEED_NEXT_APPOINTMENT_ID],
    )

    // Ensure counters never reuse existing primary keys after restore.
    // Appointment floor ($1) must advance legacy meta rows (e.g. 350091 → ≥ 360000).
    await this.pool.query(
      `UPDATE medis_mock_meta
       SET value = GREATEST(
         value,
         $1::bigint,
         COALESCE((SELECT MAX(id) + 1 FROM medis_mock_patients), $1::bigint)
       )
       WHERE key = 'next_patient_id'`,
      [SEED_NEXT_PATIENT_ID],
    )
    await this.pool.query(
      `UPDATE medis_mock_meta
       SET value = GREATEST(
         value,
         $1::bigint,
         COALESCE((SELECT MAX(id) + 1 FROM medis_mock_appointments), $1::bigint)
       )
       WHERE key = 'next_appointment_id'`,
      [SEED_NEXT_APPOINTMENT_ID],
    )

    return this
  }

  async close() {
    if (this.pool) {
      await this.pool.end()
      this.pool = null
    }
  }

  async reset() {
    await this.pool.query('DELETE FROM medis_mock_appointments')
    await this.pool.query('DELETE FROM medis_mock_patients')
    await this.pool.query(
      `UPDATE medis_mock_meta SET value = $1 WHERE key = 'next_patient_id'`,
      [SEED_NEXT_PATIENT_ID],
    )
    await this.pool.query(
      `UPDATE medis_mock_meta SET value = $1 WHERE key = 'next_appointment_id'`,
      [SEED_NEXT_APPOINTMENT_ID],
    )
  }

  async _nextId(key) {
    const { rows } = await this.pool.query(
      `UPDATE medis_mock_meta
       SET value = value + 1
       WHERE key = $1
       RETURNING value - 1 AS id`,
      [key],
    )
    return Number(rows[0].id)
  }

  async hasPatient(id) {
    const { rowCount } = await this.pool.query(
      'SELECT 1 FROM medis_mock_patients WHERE id = $1',
      [id],
    )
    return rowCount > 0
  }

  async getPatient(id) {
    const { rows } = await this.pool.query(
      'SELECT payload FROM medis_mock_patients WHERE id = $1',
      [id],
    )
    return rows[0] ? rows[0].payload : null
  }

  async savePatient(fields) {
    const id = await this._nextId('next_patient_id')
    const record = { Id: id, ...fields }
    await this.pool.query(
      'INSERT INTO medis_mock_patients(id, payload) VALUES ($1, $2::jsonb)',
      [id, JSON.stringify(record)],
    )
    return record
  }

  async hasTakenSlot(key) {
    const { rowCount } = await this.pool.query(
      'SELECT 1 FROM medis_mock_appointments WHERE slot_key = $1',
      [key],
    )
    return rowCount > 0
  }

  async getAppointment(id) {
    const { rows } = await this.pool.query(
      'SELECT payload FROM medis_mock_appointments WHERE id = $1',
      [id],
    )
    return rows[0] ? rows[0].payload : null
  }

  async createAppointment(fields, slotKey) {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const taken = await client.query(
        'SELECT 1 FROM medis_mock_appointments WHERE slot_key = $1 FOR UPDATE',
        [slotKey],
      )
      if (taken.rowCount > 0) {
        await client.query('ROLLBACK')
        return { ok: false, reason: 'slot_conflict' }
      }
      // Atomic row update (locks meta): floor at seed, then allocate unique id.
      const idRes = await client.query(
        `UPDATE medis_mock_meta
         SET value = GREATEST(value, $1::bigint) + 1
         WHERE key = 'next_appointment_id'
         RETURNING (value - 1) AS id`,
        [SEED_NEXT_APPOINTMENT_ID],
      )
      const id = Number(idRes.rows[0].id)
      const created = { Id: id, ...fields }
      await client.query(
        `INSERT INTO medis_mock_appointments(id, payload, slot_key)
         VALUES ($1, $2::jsonb, $3)`,
        [id, JSON.stringify(created), slotKey],
      )
      await client.query('COMMIT')
      return { ok: true, appointment: created }
    } catch (err) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // ignore
      }
      throw err
    } finally {
      client.release()
    }
  }

  async deleteAppointment(appointmentId) {
    const { rows } = await this.pool.query(
      'DELETE FROM medis_mock_appointments WHERE id = $1 RETURNING payload',
      [appointmentId],
    )
    return rows[0] ? rows[0].payload : null
  }

  async getMeta() {
    const patients = await this.pool.query('SELECT COUNT(*)::int AS c FROM medis_mock_patients')
    const appointments = await this.pool.query(
      'SELECT COUNT(*)::int AS c FROM medis_mock_appointments',
    )
    const nextAppt = await this.pool.query(
      `SELECT value FROM medis_mock_meta WHERE key = 'next_appointment_id'`,
    )
    const nextPatient = await this.pool.query(
      `SELECT value FROM medis_mock_meta WHERE key = 'next_patient_id'`,
    )
    return {
      mode: this.mode,
      durable: this.durable,
      patientCount: patients.rows[0].c,
      appointmentCount: appointments.rows[0].c,
      nextAppointmentId: Number(nextAppt.rows[0]?.value ?? SEED_NEXT_APPOINTMENT_ID),
      nextPatientId: Number(nextPatient.rows[0]?.value ?? SEED_NEXT_PATIENT_ID),
    }
  }
}

module.exports = { PostgresStore }
