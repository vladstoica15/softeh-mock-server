# 1. Folosim o versiune oficială și foarte mică de Node.js (Alpine Linux) ca să economisim spațiu
FROM node:20-alpine

# 2. Setăm folderul de lucru în interiorul containerului Linux
WORKDIR /app

# 3. Copiem doar fișierele de configurare a pachetelor
COPY package*.json ./

# 4. Instalăm Express direct în container (fără să îți încarce PC-ul tău local)
RUN npm install --production

# 5. Copiem și restul codului (în special server.js cel nou)
COPY . .

# 6. Deschidem portul 4000 spre exterior, ca să poată vorbi cu MedicApp
EXPOSE 4000

# 7. Comanda oficială care pornește serverul RPC Softeh
CMD ["npm", "start"]
