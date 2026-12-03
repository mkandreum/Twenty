#!/bin/sh
set -e

# --- Copia de seguridad de la base de datos antes de tocar nada ---
DB_FILE="${DATABASE_URL#file:}"
if [ -f "$DB_FILE" ]; then
    BACKUP_DIR="$(dirname "$DB_FILE")/backups"
    mkdir -p "$BACKUP_DIR"
    cp "$DB_FILE" "$BACKUP_DIR/$(basename "$DB_FILE" .db)-$(date +%Y%m%d-%H%M%S).db"
    # Conservar solo las 10 copias más recientes
    ls -1t "$BACKUP_DIR"/*.db 2>/dev/null | tail -n +11 | xargs -r rm -f
    echo "💾 Copia de seguridad guardada en $BACKUP_DIR"
fi

# --- Migraciones (sin pérdida de datos; antes se usaba db push --accept-data-loss) ---
echo "Aplicando migraciones..."
if ! npx prisma migrate deploy; then
    # Base de datos creada con el antiguo "db push": se marca la migración
    # inicial como ya aplicada (coincide con el esquema anterior) y se reintenta.
    echo "Base de datos existente sin historial de migraciones: registrando la migración inicial..."
    npx prisma migrate resolve --applied 0_init
    npx prisma migrate deploy
fi

echo "Starting application..."
exec node dist/index.js
