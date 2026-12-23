'use strict';

const { Pool } = require('pg');

// ---------------------------------------------------------------------------
// Pool de conexiones a PostgreSQL
// ---------------------------------------------------------------------------
// Lee TODA la configuración desde variables de entorno.
// En Docker local:  DB_HOST = 'db' (nombre del servicio en docker-compose.yml)
// En Neon/Vercel:   DATABASE_URL pooled de Neon
// Nunca hardcodear 'localhost', credenciales ni puertos aquí.
// ---------------------------------------------------------------------------

let pool;

if (process.env.DATABASE_URL) {
  // Neon (usar la connection string pooled en la aplicación desplegada)
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ...(process.env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
    max: process.env.NODE_ENV === 'production' ? 3 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });
} else {
  // Variables individuales (Docker local y development)
  pool = new Pool({
    host:     process.env.DB_HOST,      // 'db' en Docker
    port:     parseInt(process.env.DB_PORT || '5432', 10),
    user:     process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl:      process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max:      process.env.NODE_ENV === 'production' ? 3 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });
}

// Log mínimo para saber si la conexión fue exitosa al arrancar
pool.on('connect', () => {
  console.log('[db] Nueva conexión al pool de PostgreSQL establecida.');
});

pool.on('error', (err) => {
  console.error('[db] Error inesperado en el pool de PostgreSQL:', err.message);
});

module.exports = pool;
