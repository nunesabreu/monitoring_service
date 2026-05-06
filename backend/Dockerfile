# ── Stage 1: Instala dependências ─────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev

# ── Stage 2: Build TypeScript ──────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm install

COPY tsconfig.json ./
COPY prisma ./prisma
COPY src ./src

RUN npm run build
RUN npx prisma generate

# ── Stage 3: Runtime final ─────────────────────────────────────────────────────
FROM node:20-alpine AS runtime

WORKDIR /app

# Copia apenas o necessário para produção
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY prisma ./prisma
COPY package.json ./

EXPOSE 8080

# O CMD é sobrescrito no docker-compose para o worker
CMD ["node", "dist/server.js"]
