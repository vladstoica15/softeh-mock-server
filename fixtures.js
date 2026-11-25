/**
 * Reused fictional Royal/demo fixtures from the legacy JSON-RPC mock,
 * reshaped for Softeh Api Medis 1.0.0 OpenAPI DTOs.
 */

'use strict'

/** @type {ReadonlyArray<{ Id: string, Name: string }>} */
const LOCATIONS = Object.freeze([
  { Id: '9', Name: 'Demo Live Spital - Pavilion Central' },
  { Id: '10', Name: 'Demo Live Spital - Policlinică' },
])

/** @type {ReadonlyArray<{ Id: string, Name: string }>} */
const SPECIALTIES = Object.freeze([
  { Id: '46', Name: 'Cardiologie / Dermatologie (demo)' },
  { Id: '6', Name: 'Pediatrie / Kinetoterapie (demo)' },
])

/**
 * Physicians from legacy lista_medici (ids 407–410).
 * @type {ReadonlyArray<{ Id: string, FirstName: string, LastName: string, Specialities: Array<{ Id: string, Name: string }> }>}
 */
const PHYSICIANS = Object.freeze([
  {
    Id: '407',
    FirstName: 'Andrei',
    LastName: 'Ionescu',
    Specialities: [{ Id: '46', Name: 'Cardiologie' }],
  },
  {
    Id: '408',
    FirstName: 'Maria',
    LastName: 'Elena',
    Specialities: [{ Id: '46', Name: 'Dermatologie' }],
  },
  {
    Id: '409',
    FirstName: 'George',
    LastName: 'Popescu',
    Specialities: [{ Id: '6', Name: 'Pediatrie' }],
  },
  {
    Id: '410',
    FirstName: 'Cristian',
    LastName: 'Radu',
    Specialities: [{ Id: '6', Name: 'Kinetoterapie' }],
  },
])

/**
 * Investigations (= bookable services for MVP) with specialty/location/price.
 * Derived from legacy slot price fields (200/250).
 */
const INVESTIGATIONS = Object.freeze([
  {
    Investigation: { Id: '1001', Code: 'CONS-CARDIO', Name: 'Consultație cardiologie' },
    Speciality: { Id: '46', Code: '46', Name: 'Cardiologie' },
    Location: { Id: '9', Code: '9', Name: 'Demo Live Spital - Pavilion Central' },
    Price: { Amount: 200, Currency: 'RON' },
  },
  {
    Investigation: { Id: '1002', Code: 'CONS-DERM', Name: 'Consultație dermatologie' },
    Speciality: { Id: '46', Code: '46', Name: 'Dermatologie' },
    Location: { Id: '9', Code: '9', Name: 'Demo Live Spital - Pavilion Central' },
    Price: { Amount: 200, Currency: 'RON' },
  },
  {
    Investigation: { Id: '1003', Code: 'CONS-PED', Name: 'Consultație pediatrie' },
    Speciality: { Id: '6', Code: '6', Name: 'Pediatrie' },
    Location: { Id: '9', Code: '9', Name: 'Demo Live Spital - Pavilion Central' },
    Price: { Amount: 250, Currency: 'RON' },
  },
  {
    Investigation: { Id: '1004', Code: 'CONS-KINE', Name: 'Consultație kinetoterapie' },
    Speciality: { Id: '6', Code: '6', Name: 'Kinetoterapie' },
    Location: { Id: '10', Code: '10', Name: 'Demo Live Spital - Policlinică' },
    Price: { Amount: 250, Currency: 'RON' },
  },
])

/**
 * Base available interval times (clock grid).
 * Duration minutes match legacy `durata`.
 * Calendar day is computed by {@link getDefaultIntervalDate}.
 */
const BASE_INTERVALS = Object.freeze([
  { time: '09:00:00', duration: 30, price: 200 },
  { time: '09:30:00', duration: 30, price: 200 },
  { time: '14:00:00', duration: 30, price: 250 },
  { time: '14:30:00', duration: 30, price: 250 },
])

/** Days ahead of "today" (UTC calendar) for synthetic availability. */
const INTERVAL_OFFSET_DAYS = Number(process.env.MEDIS_MOCK_INTERVAL_OFFSET_DAYS || 14)

/**
 * Deterministic future YYYY-MM-DD for GetIntervals / CreateAppointment / RPC slots.
 * Uses UTC date parts so Render and local tests agree when run the same UTC day.
 * OpenAPI date-time values are built as `${ymd}T${hms}` (no TZ suffix).
 *
 * @param {Date} [now]
 * @returns {string}
 */
function getDefaultIntervalDate(now = new Date()) {
  const offset = Number.isFinite(INTERVAL_OFFSET_DAYS) ? INTERVAL_OFFSET_DAYS : 14
  const d = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
  )
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

module.exports = {
  LOCATIONS,
  SPECIALTIES,
  PHYSICIANS,
  INVESTIGATIONS,
  BASE_INTERVALS,
  INTERVAL_OFFSET_DAYS,
  getDefaultIntervalDate,
}
