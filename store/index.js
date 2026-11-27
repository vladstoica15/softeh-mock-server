'use strict'

const { MemoryStore } = require('./memory-store')
const { FileStore } = require('./file-store')
const { PostgresStore } = require('./postgres-store')

/**
 * Resolve store mode from env.
 *
 * - memory (default): volatile process Maps
 * - file: JSON file (offline tests / local only — NOT durable on Render ephemeral disk)
 * - postgres: Render-compatible durable store (requires MEDIS_MOCK_DURABLE_DATABASE_URL)
 *
 * Durable modes NEVER silently fall back to memory.
 */
function resolveStoreMode(env = process.env) {
  const raw = String(env.MEDIS_MOCK_STORE || 'memory').trim().toLowerCase()
  if (!raw || raw === 'memory' || raw === 'volatile') return 'memory'
  if (raw === 'file' || raw === 'json') return 'file'
  if (raw === 'postgres' || raw === 'pg' || raw === 'durable') return 'postgres'
  const err = new Error(
    `Unsupported MEDIS_MOCK_STORE="${raw}". Use memory | file | postgres.`,
  )
  err.code = 'MEDIS_MOCK_STORE_INVALID'
  throw err
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @param {{ Pool?: unknown }} [deps] optional pg.Pool override for tests
 */
async function createStore(env = process.env, deps = {}) {
  const mode = resolveStoreMode(env)

  if (mode === 'memory') {
    const store = new MemoryStore()
    await store.init()
    return store
  }

  if (mode === 'file') {
    const filePath = String(env.MEDIS_MOCK_STORE_PATH || '').trim()
    if (!filePath) {
      const err = new Error(
        'MEDIS_MOCK_STORE=file requires MEDIS_MOCK_STORE_PATH. Refusing to start with volatile memory.',
      )
      err.code = 'MEDIS_MOCK_STORE_CONFIG'
      throw err
    }
    const store = new FileStore(filePath)
    await store.init()
    return store
  }

  if (mode === 'postgres') {
    const url = String(env.MEDIS_MOCK_DURABLE_DATABASE_URL || '').trim()
    if (!url) {
      const err = new Error(
        'MEDIS_MOCK_STORE=postgres requires MEDIS_MOCK_DURABLE_DATABASE_URL. Refusing to start with volatile memory. Do not point this at MedicApp Staging/Production databases.',
      )
      err.code = 'MEDIS_MOCK_STORE_CONFIG'
      throw err
    }
    const store = new PostgresStore(url, { Pool: deps.Pool })
    await store.init()
    return store
  }

  const err = new Error(`Unhandled MEDIS_MOCK_STORE mode: ${mode}`)
  err.code = 'MEDIS_MOCK_STORE_INVALID'
  throw err
}

const {
  SEED_NEXT_APPOINTMENT_ID,
  SEED_NEXT_PATIENT_ID,
  computeNextAppointmentCounter,
} = require('./constants')

module.exports = {
  createStore,
  resolveStoreMode,
  computeNextAppointmentCounter,
  SEED_NEXT_APPOINTMENT_ID,
  SEED_NEXT_PATIENT_ID,
  MemoryStore,
  FileStore,
  PostgresStore,
}
