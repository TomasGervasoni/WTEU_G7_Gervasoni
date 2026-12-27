'use strict';

// =============================================================================
// Seguridad/SeguridadServices/SeguridadServices.js
// Lógica de negocio del módulo Seguridad (CU-001 a CU-003 y CU-036).
// No conoce Express ni req/res — solo recibe datos y devuelve resultados.
// =============================================================================

const bcrypt = require('bcrypt');
const jwt    = require('jsonwebtoken');
const pool   = require('../../config/db');
const mail   = require('./SeguridadMailService');

// Rondas de bcrypt — 12 es un buen balance seguridad/velocidad
const SALT_ROUNDS = 12;

// Ingresos fallidos permitidos por cuenta cada 24 horas (CU-002)
const MAX_INTENTOS = 10;

// ─────────────────────────────────────────────────────────────────────────────
// CU-001 — Registrar Usuario
// Precondiciones : usuario y email únicos en la BD.
// Postcondición éxito: usuario creado en tabla `usuarios` + fila en `clientes`.
// Postcondición falla: lanza error con mensaje descriptivo para el Adapter.
// ─────────────────────────────────────────────────────────────────────────────
async function registrarUsuario({ usuario, nombre, email, password }) {
  // Verificar duplicados (CU-001 flujo alternativo A1)
  const existe = await pool.query(
    'SELECT id FROM usuarios WHERE usuario = $1 OR email = $2',
    [usuario.trim(), email.trim().toLowerCase()]
  );
  if (existe.rows.length > 0) {
    const err = new Error('El usuario o email ya existe');
    err.status = 409;
    throw err;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Transacción: insertar usuario + perfil de cliente atómicamente
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const resUsuario = await client.query(
      `INSERT INTO usuarios (usuario, nombre, email, password_hash, rol)
       VALUES ($1, $2, $3, $4, 'cliente')
       RETURNING id, usuario, nombre, email, rol`,
      [usuario.trim(), nombre.trim(), email.trim().toLowerCase(), passwordHash]
    );
    const nuevoUsuario = resUsuario.rows[0];

    // Crear perfil cliente (CU-004 se inicia aquí automáticamente)
    await client.query(
      `INSERT INTO clientes (usuario_id, nombre_completo)
       VALUES ($1, $2)`,
      [nuevoUsuario.id, nombre.trim()]
    );

    await client.query('COMMIT');
    return nuevoUsuario;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-002 — Iniciar Sesión
// El mensaje de error SIEMPRE es genérico (no distingue usuario/contraseña).
// Retorna el payload del token, no el token en sí (eso lo hace el Adapter).
// ─────────────────────────────────────────────────────────────────────────────
async function autenticarUsuario({ usuario, password }) {
  const ERROR_GENERICO = new Error('Usuario o contraseña incorrectos');
  ERROR_GENERICO.status = 401;

  // El intento se cuenta antes de comparar la clave, así muchos a la vez no pasan el límite.
  // Una cuenta inexistente o dada de baja da el mismo error genérico.
  const res = await pool.query(
    `UPDATE usuarios
     SET intentos_fallidos = CASE WHEN intentos_desde > NOW() - INTERVAL '24 hours' THEN intentos_fallidos + 1 ELSE 1 END,
         intentos_desde    = CASE WHEN intentos_desde > NOW() - INTERVAL '24 hours' THEN intentos_desde ELSE NOW() END
     WHERE usuario = $1 AND activo
     RETURNING id, usuario, nombre, email, rol, password_hash, intentos_fallidos`,
    [usuario.trim()]
  );
  if (res.rows.length === 0) throw ERROR_GENERICO;

  const user = res.rows[0];
  if (user.intentos_fallidos > MAX_INTENTOS) {
    throw Object.assign(
      new Error('Demasiados intentos fallidos. Recuperá tu contraseña o probá de nuevo en 24 horas.'),
      { status: 429 }
    );
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) throw ERROR_GENERICO;

  await pool.query('UPDATE usuarios SET intentos_fallidos = 0, intentos_desde = NULL WHERE id = $1', [user.id]);

  // Payload del JWT — nunca incluir password_hash
  const payload = {
    id:      user.id,
    usuario: user.usuario,
    nombre:  user.nombre,
    email:   user.email,
    rol:     user.rol,
  };
  return payload;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-036 — Recuperar Contraseña (paso 1: mandar el enlace por mail)
// No informa si el email existe: el Adapter responde siempre lo mismo.
// ─────────────────────────────────────────────────────────────────────────────

// La clave de firma incluye la contraseña actual: al cambiarla, el enlace deja de servir
const claveReset = passwordHash => process.env.JWT_SECRET + passwordHash;

async function enviarRecuperacion(email, urlBase) {
  if (!mail.configurado()) {
    throw Object.assign(new Error('La recuperación por mail todavía no está disponible'), { status: 503 });
  }

  // Un mail cada 5 minutos por cuenta, para que no se use para llenar una casilla
  const res = await pool.query(
    `UPDATE usuarios SET mail_enviado_en = NOW()
     WHERE email = $1 AND activo AND (mail_enviado_en IS NULL OR mail_enviado_en < NOW() - INTERVAL '5 minutes')
     RETURNING id, usuario, email, password_hash`,
    [email.trim().toLowerCase()]
  );
  const user = res.rows[0];
  if (!user) return;

  const token  = jwt.sign({ id: user.id }, claveReset(user.password_hash), { expiresIn: '30m' });
  // Después del # el navegador no lo manda al servidor: el código no queda en ningún registro
  const enlace = `${urlBase}/Seguridad/SeguridadPages/SeguridadRecuperar.html#${token}`;
  const nombre = user.usuario.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

  try {
    await mail.enviarMail({
      para:   user.email,
      asunto: 'Recuperá tu contraseña',
      html:   `<p>Hola, <b>${nombre}</b>:</p>
<p>Pediste cambiar tu contraseña de Town Estilo Urbano. Entrá acá para elegir una nueva:</p>
<p><a href="${enlace}">Cambiar mi contraseña</a></p>
<p>El enlace sirve una sola vez y vence en 30 minutos. Si no lo pediste vos, ignorá este mail: tu contraseña no cambia.</p>`,
    });
  } catch (err) {
    console.error('[Seguridad] No se pudo mandar el mail:', err.message);
    await pool.query('UPDATE usuarios SET mail_enviado_en = NULL WHERE id = $1', [user.id]);
    throw Object.assign(new Error('No pudimos mandar el mail. Probá de nuevo en unos minutos.'), { status: 502 });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-036 — Recuperar Contraseña (paso 2: guardar la nueva)
// También desbloquea la cuenta y cierra las sesiones abiertas.
// ─────────────────────────────────────────────────────────────────────────────
async function cambiarPasswordConToken({ token, nuevaPassword }) {
  const ERROR_ENLACE = Object.assign(new Error('El enlace venció o ya se usó. Pedí uno nuevo.'), { status: 400 });

  const id  = Number(jwt.decode(token)?.id);
  const res = Number.isInteger(id)
    ? await pool.query('SELECT password_hash FROM usuarios WHERE id = $1 AND activo', [id])
    : { rows: [] };
  if (res.rows.length === 0) throw ERROR_ENLACE;

  const anterior = res.rows[0].password_hash;
  try {
    jwt.verify(token, claveReset(anterior));
  } catch {
    throw ERROR_ENLACE;
  }

  const hash = await bcrypt.hash(nuevaPassword, SALT_ROUNDS);
  const cambio = await pool.query(
    `UPDATE usuarios
     SET password_hash = $1, clave_cambiada_en = NOW(), actualizado_en = NOW(),
         intentos_fallidos = 0, intentos_desde = NULL
     WHERE id = $2 AND password_hash = $3`,
    [hash, id, anterior]
  );
  if (cambio.rowCount === 0) throw ERROR_ENLACE;
}

// ─────────────────────────────────────────────────────────────────────────────
// Generación del JWT de sesión (usado en CU-002)
// ─────────────────────────────────────────────────────────────────────────────
function generarJWT(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// RF-004 — Middleware requireAuth
// Verifica que la cookie `token` sea un JWT válido y que el usuario
// siga existiendo en la base de datos y esté activo (evita sesiones zombie de usuarios dados de baja).
// Si no cumple, responde 401 sin llegar al handler de la ruta.
// ─────────────────────────────────────────────────────────────────────────────
async function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({ ok: false, mensaje: 'No autenticado' });
  }
  // CSRF: el navegador siempre manda Origin al escribir. Si viene, app.js ya comprobó que esté en CORS_ORIGINS.
  if (!['GET', 'HEAD'].includes(req.method) && !req.get('origin')) {
    return res.status(403).json({ ok: false, mensaje: 'Origen no permitido' });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    // Consulta rápida para validar baja lógica (CU-007)
    const userRes = await pool.query(
      // iat viene en segundos: una sesión anterior al último cambio de contraseña ya no vale
      `SELECT activo AND (clave_cambiada_en IS NULL OR $2 >= FLOOR(EXTRACT(EPOCH FROM clave_cambiada_en))) AS activo
       FROM usuarios WHERE id = $1`,
      [payload.id, payload.iat]
    );

    if (userRes.rows.length === 0 || !userRes.rows[0].activo) {
      return res.status(401).json({ ok: false, mensaje: 'Usuario inactivo o inexistente' });
    }

    req.usuario = payload; // disponible para el Adapter y el Service del módulo destino
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ ok: false, mensaje: 'Sesión expirada o inválida' });
    }
    // Error de base de datos u otro tipo
    console.error('[requireAuth] Error al verificar estado de usuario:', err.message);
    return res.status(500).json({ ok: false, mensaje: 'Error interno al validar la sesión' });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// RF-004 — Middleware requireRole
// Se usa DESPUÉS de requireAuth. Verifica que el usuario tenga el rol esperado.
// Uso: router.get('/ruta', requireAuth, requireRole('administrador'), handler)
// ─────────────────────────────────────────────────────────────────────────────
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.usuario) {
      return res.status(401).json({ ok: false, mensaje: 'No autenticado' });
    }
    if (!roles.includes(req.usuario.rol)) {
      return res.status(403).json({ ok: false, mensaje: 'Acceso denegado: permisos insuficientes' });
    }
    next();
  };
}

module.exports = {
  registrarUsuario,
  autenticarUsuario,
  generarJWT,
  enviarRecuperacion,
  cambiarPasswordConToken,
  requireAuth,
  requireRole,
};
