const express = require('express');
const app = express();
const PORT = 4000;

app.use(express.json());

// Setări CORS pentru a permite conexiunea locală cu MedicApp
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// Baza de date simulatp în memorie pentru programări active
let localAppointments = {
  "350091": { id: "350091", medic: "407", locatie: "9", specialitate: "46", data: "2026-06-30", ora: "15:50:00", status: 1 }
};

// --- PUNCTUL CENTRAL DE ACCES SOFTEH ---
// Toate apelurile Softeh din documentație vin pe o metodă centralizată (de obicei POST)
app.post('/api/v1/rpc', (req, res) => {
  const { application, user, password, token, dataName, dataParams } = req.body;

  // 1) METODA: getToken (Autentificare Partener)
  if (application && user && password) {
    console.log(`🔑 [Softeh] Cerere token pentru utilizatorul: ${user}`);
    return res.json({
      "token": "Rar4szVh2Uu56SGE7i/GEg==+"
    });
  }

  // Verificare sumară de securitate a tokenului pentru restul metodelor
  if (!token || token !== "Rar4szVh2Uu56SGE7i/GEg==+") {
    return res.status(401).json({ errorCode: "AUTH_ERROR", errorMsg: "Token invalid sau expirat." });
  }

  // 2) METODA: getLocations (lista_locatii)
  if (dataName === "lista_locatii") {
    console.log('🏢 [Softeh] Se cere lista de locații/unități medicale.');
    return res.json({
      "dataName": "lista_locatii",
      "dataParams": [],
      "errorCode": null,
      "errorMsg": null,
      "columns": [
        { "name": "id", "type": "integer", "size": "4", "allowNull": false },
        { "name": "denumire", "type": "string", "size": "100", "allowNull": false }
      ],
      "rows": [
        { "rowId": 0, "status": "O", "values": ["9", "Demo Live Spital - Pavilion Central"] },
        { "rowId": 1, "status": "O", "values": ["10", "Demo Live Spital - Policlinică"] }
      ]
    });
  }

  // 3) METODA: getMedics (lista_medici) - Cele 4 cadre medicale
  if (dataName === "lista_medici") {
    console.log('🩺 [Softeh] Se cere lista de medici.');
    return res.json({
      "dataName": "lista_medici",
      "dataParams": [],
      "errorCode": null,
      "errorMsg": null,
      "columns": [
        { "name": "medic", "type": "integer", "size": "4", "allowNull": false },
        { "name": "nume", "type": "string", "size": "25", "allowNull": false },
        { "name": "prenume", "type": "string", "size": "25", "allowNull": false },
        { "name": "cnp", "type": "string", "size": "13", "allowNull": true },
        { "name": "cod_parafa", "type": "string", "size": "10", "allowNull": false },
        { "name": "specialitate_principala", "type": "integer", "size": "4", "allowNull": false },
        { "name": "lista_specialitati", "type": "string", "size": "50", "allowNull": false },
        { "name": "grad_profesional", "type": "string", "size": "100", "allowNull": false }
      ],
      "rows": [
        { "rowId": 0, "status": "O", "values": ["407", "Ionescu", "Andrei", null, "C12345", "46", "46", "MEDIC PRIMAR CARDIOLOG"] },
        { "rowId": 1, "status": "O", "values": ["408", "Elena", "Maria", "1234567890123", "A12345", "46", "46", "MEDIC SPECIALIST DERMATOLOG"] },
        { "rowId": 2, "status": "O", "values": ["409", "Popescu", "George", null, "B12345", "6", "6", "MEDIC PRIMAR PEDIATRU"] },
        { "rowId": 3, "status": "O", "values": ["410", "Radu", "Cristian", null, "E12345", "6", "6", "MEDIC SPECIALIST KINETOTERAPEUT"] }
      ]
    });
  }

  // 4) METODA: getLocationSchedule (program_locatie) sau getMedicSchedule (orar_medic_in_data)
  if (dataName === "program_locatie" || dataName === "orar_medic_in_data") {
    const targetMedic = String(dataParams[0] || "407");
    const casValue = targetMedic === "409" ? "1" : "0";
    const opsnajValue = "0";
    console.log(`📅 [Softeh] Se cer sloturile de timp disponibile pentru medicul ID: ${targetMedic}`);
    
    return res.json({
      "dataName": dataName,
      "dataParams": dataParams,
      "errorCode": null,
      "errorMsg": null,
      "columns": [
        { "name": "data_slot", "type": "date", "size": "6", "allowNull": false },
        { "name": "ora_start", "type": "time", "size": "6", "allowNull": false },
        { "name": "durata", "type": "integer", "size": "4", "allowNull": false },
        { "name": "locatie", "type": "integer", "size": "4", "allowNull": false },
        { "name": "medic", "type": "integer", "size": "4", "allowNull": false },
        { "name": "specialitate", "type": "integer", "size": "4", "allowNull": false },
        { "name": "pret", "type": "integer", "size": "4", "allowNull": false },
        { "name": "cas", "type": "integer", "size": "4", "allowNull": false },
        { "name": "opsnaj", "type": "integer", "size": "4", "allowNull": false }
      ],
      "rows": [
        { "rowId": 0, "status": "O", "values": ["2026-06-30", "09:00:00", "30", "9", targetMedic, "46", "200", casValue, opsnajValue] },
        { "rowId": 1, "status": "O", "values": ["2026-06-30", "09:30:00", "30", "9", targetMedic, "46", "200", casValue, opsnajValue] },
        { "rowId": 2, "status": "O", "values": ["2026-06-30", "14:00:00", "30", "9", targetMedic, "46", "250", casValue, opsnajValue] },
        { "rowId": 3, "status": "O", "values": ["2026-06-30", "14:30:00", "30", "9", targetMedic, "46", "250", casValue, opsnajValue] }
      ]
    });
  }

  // 5) METODA: addAppointment (adauga_programare)
  if (dataName === "adauga_programare") {
    // În documentație parametrii vin în array-ul dataParams în ordine pozițională:
    // [medic_id, locatie_id, specialitate_id, data, start_hour, end_hour, nume, prenume, ...]
    const [medicId, locatieId, specId, dataProgr, oraStart, oraEnd, nume, prenume, , telefon] = dataParams;
    const generatedId = String(Math.floor(Math.random() * 100000) + 400000);

    // Salvare în memoria locală
    localAppointments[generatedId] = { id: generatedId, medic: medicId, locatie: locatieId, specialitate: specId, data: dataProgr, ora: oraStart, status: 1 };
    
    console.log(`🚀 [Softeh] Programare adăugată cu succes pentru: ${nume} ${prenume} (ID: ${generatedId})`);

    return res.json({
      "dataName": "adauga_programare",
      "dataParams": dataParams,
      "errorCode": null,
      "errorMsg": null,
      "columns": [
        { "name": "idprogramare", "type": "integer", "size": "4", "allowNull": false }
      ],
      "rows": [
        { "rowId": 0, "status": "O", "values": [generatedId] }
      ]
    });
  }

  // 6) METODA: cancelAppointment (sterge_programare)
  if (dataName === "sterge_programare") {
    const appointmentId = String(dataParams[0]);
    console.log(`❌ [Softeh] Solicitare anulare pentru programarea cu ID: ${appointmentId}`);

    if (localAppointments[appointmentId]) {
      localAppointments[appointmentId].status = -1; // -1 înseamnă anulată prin platformă partener conform documentației
    }

    return res.json({
      "dataName": "sterge_programare",
      "dataParams": dataParams,
      "errorCode": null,
      "errorMsg": null,
      "columns": [
        { "name": "ret", "type": "integer", "size": "4", "allowNull": false }
      ],
      "rows": [
        { "rowId": 0, "status": "O", "values": ["1"] } // "1" indică succes
      ]
    });
  }

  // Fallback pentru metode neimplementate sau greșite
  return res.status(400).json({ errorMsg: `Metoda sau structura '${dataName}' nu este recunoscută.` });
});

app.listen(PORT, () => {
  console.log(`🌐 Softeh HIS Simulator conform documentației oficiale rulează pe portul ${PORT}`);
});
