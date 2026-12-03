<div align="center">

# 🔢 Twenty

**Aplicación web desarrollada por Xyon Platforms**

*Un producto de [Xyon Platforms](https://github.com/mkandreum)*

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white)

</div>

---

## ¿Qué es Twenty?

Twenty es una aplicación web funcional desarrollada y desplegada en producción por Xyon Platforms. Construida con TypeScript y Vite, self-hosted vía Docker y Coolify.

## ✨ Funcionalidades

- Interfaz web moderna y reactiva
- Gestión y administración de contenido
- Despliegue self-hosted vía Docker

## 🛠️ Stack técnico

| Capa | Tecnología |
|------|----------|
| Frontend | React + TypeScript + Vite |
| Backend | Node.js + TypeScript |
| Despliegue | Docker + Coolify |

## 🚀 Instalación

```bash
git clone https://github.com/mkandreum/Twenty.git
cd Twenty
export JWT_SECRET=$(openssl rand -hex 32)   # obligatorio
docker compose up -d
```

### Variables de entorno

| Variable | Obligatoria | Para qué |
|----------|-------------|----------|
| `JWT_SECRET` | Sí | Firma de las sesiones. Valor largo y aleatorio; el servidor no arranca con una clave vacía o de ejemplo. |
| `MASTER_INVITE_CODE` | No | Código de invitación maestro. Si no se define, solo valen las invitaciones generadas por usuarios. |
| `FRONTEND_URL` | Sí | URL pública (CORS y enlaces de los emails). |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | No | Envío de invitaciones y recuperación de contraseña. |

### Base de datos

SQLite en el volumen `twenty_data`. Al arrancar, `start.sh` guarda una copia en `data/backups/` (las 10 últimas) y aplica las migraciones de `backend/prisma/migrations` con `prisma migrate deploy`, sin pérdida de datos.

Para cambiar el esquema: editar `schema.prisma` y crear la migración con `npx prisma migrate dev --name descripcion`.

### Desarrollo local

```bash
cd backend && cp .env.example .env   # y rellena JWT_SECRET
npm install && npx prisma migrate deploy && npm run dev
# en otra terminal
cd frontend && npm install && npm run dev
```

## 🏢 Xyon Platforms

Twenty es un producto desarrollado y mantenido por **Xyon Platforms**, empresa especializada en soluciones digitales para negocios locales y pymes.

> © Xyon Platforms — Todos los derechos reservados
