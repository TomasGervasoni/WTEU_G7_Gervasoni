'use strict';

// =============================================================================
// Contenido/ContenidoContenedor.js — Router del módulo Contenido
// Perfil de Instagram y ranking de reels (solo lectura).
// =============================================================================

const express = require('express');
const router  = express.Router();

const adapters = require('./ContenidoAdapters/ContenidoAdapters');

// cross-module: autenticación y autorización por rol vienen de Seguridad
const { requireAuth, requireRole } = require('../Seguridad/SeguridadServices/SeguridadServices');

router.get('/admin/instagram', requireAuth, requireRole('administrador'), adapters.instagram);

module.exports = router;
