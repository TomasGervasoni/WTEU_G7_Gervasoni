'use strict';

// =============================================================================
// Contenido/ContenidoAdapters/ContenidoAdapters.js
// Controladores HTTP del módulo Contenido.
// =============================================================================

const { obtenerInstagram } = require('../ContenidoServices/ContenidoServices');

// GET /api/v1/contenido/admin/instagram (admin)
async function instagram(_req, res, next) {
  try {
    return res.status(200).json({ ok: true, ...await obtenerInstagram() });
  } catch (err) {
    next(err);
  }
}

module.exports = { instagram };
