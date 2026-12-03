# Stage 1: Build Frontend
FROM node:22-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
# El frontend lo sirve el mismo servidor Express, así que la API va en /api
ENV VITE_API_URL=/api
RUN npm run build

# Stage 2: Build Backend
FROM node:22-slim AS backend-build
WORKDIR /app/backend
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
COPY backend/package*.json ./
RUN npm ci
COPY backend/ .
RUN npx prisma generate
RUN npm run build

# Stage 3: Production Runner
FROM node:22-slim
WORKDIR /app

# openssl lo necesita Prisma
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

# Dependencias de producción del backend
COPY backend/package*.json ./
RUN npm ci --omit=dev

# Esquema y migraciones de Prisma
COPY --from=backend-build /app/backend/prisma ./prisma
RUN npx prisma generate

# Backend compilado y frontend en /public
COPY --from=backend-build /app/backend/dist ./dist
COPY --from=frontend-build /app/frontend/dist ./public

RUN mkdir -p uploads data

EXPOSE 5000

ENV NODE_ENV=production
ENV PORT=5000

COPY start.sh ./
RUN chmod +x start.sh

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["./start.sh"]
