FROM node:20-alpine

# Outils de compilation requis pour better-sqlite3 (module natif)
RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

EXPOSE 3001

CMD ["node", "server.js"]
