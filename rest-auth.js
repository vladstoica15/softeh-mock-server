/**
 * OpenAPI AccessTokenAuth — header name `AccessToken`.
 * Synthetic local token only (never a real Softeh credential).
 */

'use strict'

const MOCK_ACCESS_TOKEN =
  process.env.MEDIS_MOCK_ACCESS_TOKEN?.trim() || 'medis-mock-access-token-local-only'

function requireAccessToken(req, res, next) {
  const token = req.get('AccessToken') || req.get('accesstoken')
  if (!token || token !== MOCK_ACCESS_TOKEN) {
    return res.status(401).json({
      message: 'Unauthorized: missing or invalid AccessToken header.',
      returnValue: 401,
    })
  }
  return next()
}

module.exports = {
  MOCK_ACCESS_TOKEN,
  requireAccessToken,
}
