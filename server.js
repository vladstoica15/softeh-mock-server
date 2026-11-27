/**
 * Softeh mock server
 * - Legacy JSON-RPC: POST /api/v1/rpc (preserved)
 * - New Medis REST MVP: /api/v1/{Noms|Physician|Appointments|Patient}/...
 *
 * Do not deploy this branch to the existing Render service without a separate review.
 */

'use strict'

const express = require('express')
const { mountLegacyRpc } = require('./rpc')
const { requireAccessToken, MOCK_ACCESS_TOKEN } = require('./rest-auth')
const { mountRestRoutes, initRestStore, __getMockMeta } = require('./rest-routes')

const app = express()
const PORT = Number(process.env.PORT || 4000)
/** Render and other PaaS require binding all interfaces. */
const HOST = process.env.HOST || '0.0.0.0'

app.use(express.json())

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, AccessToken, X-Mock-Force-Error, X-Mock-Force-Timeout-Ms, X-Mock-Empty-Intervals',
  )
  if (req.method === 'OPTIONS') return res.sendStatus(200)
  return next()
})

app.get('/healthz', async (_req, res) => {
  let storeMeta = null
  try {
    storeMeta = await __getMockMeta()
  } catch {
    storeMeta = null
  }
  res.status(200).json({
    ok: true,
    mockOnly: true,
    testOnlyMarker: 'MEDIS_REST_MOCK_MVP',
    rpc: true,
    restMvp: true,
    accessTokenHeader: 'AccessToken',
    // Never print the token value.
    mockTokenConfigured: Boolean(MOCK_ACCESS_TOKEN),
    storeMode: storeMeta?.mode ?? 'unknown',
    storeDurable: storeMeta?.durable === true,
  })
})

// Legacy RPC — no AccessToken header (obsolete partner token-in-body flow).
mountLegacyRpc(app)

// New REST MVP — AccessToken required on all documented routes below.
const restRouter = express.Router()
restRouter.use(requireAccessToken)
mountRestRoutes(restRouter)
app.use(restRouter)

function startServer(port = PORT, host = HOST) {
  return app.listen(port, host, () => {
    console.log(`Softeh mock listening on ${host}:${port} (RPC + Medis REST MVP) [mock-only]`)
  })
}

async function bootstrap(env = process.env) {
  await initRestStore(env)
  return startServer()
}

if (require.main === module) {
  bootstrap().catch((err) => {
    console.error('[medis-mock] fatal startup error:', err && err.message ? err.message : err)
    process.exit(1)
  })
}

module.exports = {
  app,
  startServer,
  bootstrap,
  initRestStore,
}
