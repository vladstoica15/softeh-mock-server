'use strict'

/** Seed counters. Appointment floor avoids collision with Staging external_app_id 350091. */
const SEED_NEXT_PATIENT_ID = 50001
const SEED_NEXT_APPOINTMENT_ID = 360000

/**
 * Effective next appointment id must be at least the seed floor, any persisted
 * counter, and max(existing appointment id) + 1.
 *
 * @param {{ persistedNext?: number | null, maxAppointmentId?: number | null, seed?: number }} input
 */
function computeNextAppointmentCounter(input = {}) {
  const seed = Number(input.seed ?? SEED_NEXT_APPOINTMENT_ID)
  const persistedRaw = input.persistedNext
  const persisted =
    persistedRaw == null || persistedRaw === ''
      ? seed
      : Number(persistedRaw)
  const maxIdRaw = input.maxAppointmentId
  const maxId =
    maxIdRaw == null || maxIdRaw === '' ? null : Number(maxIdRaw)
  const fromMax =
    maxId != null && Number.isFinite(maxId) && maxId > 0 ? Math.floor(maxId) + 1 : seed
  const persistedSafe = Number.isFinite(persisted) ? Math.floor(persisted) : seed
  return Math.max(seed, persistedSafe, fromMax)
}

module.exports = {
  SEED_NEXT_PATIENT_ID,
  SEED_NEXT_APPOINTMENT_ID,
  computeNextAppointmentCounter,
}
