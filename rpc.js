/**
 * Legacy JSON-RPC Softeh mock — preserved unchanged in behavior.
 * Royal Medis REST development must use /api/v1 REST routes, not this RPC.
 */

'use strict'

const { getDefaultIntervalDate } = require('./fixtures')

function mountLegacyRpc(app) {
  const slotDate = getDefaultIntervalDate()
  const localAppointments = {
    '350091': {
      id: '350091',
      medic: '407',
      locatie: '9',
      specialitate: '46',
      data: slotDate,
      ora: '15:50:00',
      status: 1,
    },
  }

  app.post('/api/v1/rpc', (req, res) => {
    const { application, user, password, token, dataName, dataParams } = req.body || {}

    if (application && user && password) {
      console.log(`[Softeh-RPC] token request for user: ${user}`)
      return res.json({
        token: 'Rar4szVh2Uu56SGE7i/GEg==+',
      })
    }

    if (!token || token !== 'Rar4szVh2Uu56SGE7i/GEg==+') {
      return res.status(401).json({ errorCode: 'AUTH_ERROR', errorMsg: 'Token invalid sau expirat.' })
    }

    if (dataName === 'lista_locatii') {
      return res.json({
        dataName: 'lista_locatii',
        dataParams: [],
        errorCode: null,
        errorMsg: null,
        columns: [
          { name: 'id', type: 'integer', size: '4', allowNull: false },
          { name: 'denumire', type: 'string', size: '100', allowNull: false },
        ],
        rows: [
          { rowId: 0, status: 'O', values: ['9', 'Demo Live Spital - Pavilion Central'] },
          { rowId: 1, status: 'O', values: ['10', 'Demo Live Spital - Policlinică'] },
        ],
      })
    }

    if (dataName === 'lista_medici') {
      return res.json({
        dataName: 'lista_medici',
        dataParams: [],
        errorCode: null,
        errorMsg: null,
        columns: [
          { name: 'medic', type: 'integer', size: '4', allowNull: false },
          { name: 'nume', type: 'string', size: '25', allowNull: false },
          { name: 'prenume', type: 'string', size: '25', allowNull: false },
          { name: 'cnp', type: 'string', size: '13', allowNull: true },
          { name: 'cod_parafa', type: 'string', size: '10', allowNull: false },
          { name: 'specialitate_principala', type: 'integer', size: '4', allowNull: false },
          { name: 'lista_specialitati', type: 'string', size: '50', allowNull: false },
          { name: 'grad_profesional', type: 'string', size: '100', allowNull: false },
        ],
        rows: [
          {
            rowId: 0,
            status: 'O',
            values: ['407', 'Ionescu', 'Andrei', null, 'C12345', '46', '46', 'MEDIC PRIMAR CARDIOLOG'],
          },
          {
            rowId: 1,
            status: 'O',
            values: [
              '408',
              'Elena',
              'Maria',
              '1234567890123',
              'A12345',
              '46',
              '46',
              'MEDIC SPECIALIST DERMATOLOG',
            ],
          },
          {
            rowId: 2,
            status: 'O',
            values: ['409', 'Popescu', 'George', null, 'B12345', '6', '6', 'MEDIC PRIMAR PEDIATRU'],
          },
          {
            rowId: 3,
            status: 'O',
            values: [
              '410',
              'Radu',
              'Cristian',
              null,
              'E12345',
              '6',
              '6',
              'MEDIC SPECIALIST KINETOTERAPEUT',
            ],
          },
        ],
      })
    }

    if (dataName === 'program_locatie' || dataName === 'orar_medic_in_data') {
      const params = Array.isArray(dataParams) ? dataParams : []
      const targetMedic = String(params[0] || '407')
      const casValue = targetMedic === '409' ? '1' : '0'
      const dataSlot = getDefaultIntervalDate()
      return res.json({
        dataName,
        dataParams: params,
        errorCode: null,
        errorMsg: null,
        columns: [
          { name: 'data_slot', type: 'date', size: '6', allowNull: false },
          { name: 'ora_start', type: 'time', size: '6', allowNull: false },
          { name: 'durata', type: 'integer', size: '4', allowNull: false },
          { name: 'locatie', type: 'integer', size: '4', allowNull: false },
          { name: 'medic', type: 'integer', size: '4', allowNull: false },
          { name: 'specialitate', type: 'integer', size: '4', allowNull: false },
          { name: 'pret', type: 'integer', size: '4', allowNull: false },
          { name: 'cas', type: 'integer', size: '4', allowNull: false },
          { name: 'opsnaj', type: 'integer', size: '4', allowNull: false },
        ],
        rows: [
          {
            rowId: 0,
            status: 'O',
            values: [dataSlot, '09:00:00', '30', '9', targetMedic, '46', '200', casValue, '0'],
          },
          {
            rowId: 1,
            status: 'O',
            values: [dataSlot, '09:30:00', '30', '9', targetMedic, '46', '200', casValue, '0'],
          },
          {
            rowId: 2,
            status: 'O',
            values: [dataSlot, '14:00:00', '30', '9', targetMedic, '46', '250', casValue, '0'],
          },
          {
            rowId: 3,
            status: 'O',
            values: [dataSlot, '14:30:00', '30', '9', targetMedic, '46', '250', casValue, '0'],
          },
        ],
      })
    }

    if (dataName === 'adauga_programare') {
      const params = Array.isArray(dataParams) ? dataParams : []
      const [medicId, locatieId, specId, dataProgr, oraStart] = params
      const generatedId = String(Math.floor(Math.random() * 100000) + 400000)
      localAppointments[generatedId] = {
        id: generatedId,
        medic: medicId,
        locatie: locatieId,
        specialitate: specId,
        data: dataProgr,
        ora: oraStart,
        status: 1,
      }
      return res.json({
        dataName: 'adauga_programare',
        dataParams: params,
        errorCode: null,
        errorMsg: null,
        columns: [{ name: 'idprogramare', type: 'integer', size: '4', allowNull: false }],
        rows: [{ rowId: 0, status: 'O', values: [generatedId] }],
      })
    }

    if (dataName === 'sterge_programare') {
      const params = Array.isArray(dataParams) ? dataParams : []
      const appointmentId = String(params[0])
      if (localAppointments[appointmentId]) {
        localAppointments[appointmentId].status = -1
      }
      return res.json({
        dataName: 'sterge_programare',
        dataParams: params,
        errorCode: null,
        errorMsg: null,
        columns: [{ name: 'ret', type: 'integer', size: '4', allowNull: false }],
        rows: [{ rowId: 0, status: 'O', values: ['1'] }],
      })
    }

    return res.status(400).json({ errorMsg: `Metoda sau structura '${dataName}' nu este recunoscută.` })
  })
}

module.exports = { mountLegacyRpc }
