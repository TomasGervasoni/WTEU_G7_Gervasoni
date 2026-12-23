'use strict';

// =============================================================================
// config/config.js — Switcher de window.API_URL para el frontend
// =============================================================================
// Este archivo se incluye en las páginas HTML con <script src="/config/config.js">
// antes de cualquier otro script de página, para que window.API_URL siempre
// esté disponible.
//
// Lógica:
//   - En desarrollo local, apunta a la API local.
//   - En producción, frontend y API comparten el origen de Vercel.
// =============================================================================

(function () {
  const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
  const isLocal = LOCAL_HOSTS.includes(window.location.hostname);

  window.API_URL = isLocal
    ? 'http://localhost:3000'
    : window.location.origin;

  console.log('[config] API_URL =', window.API_URL);

  // Helper global para cerrar sesión (admin y cliente)
  window.cerrarSesionAdmin = async function(event) {
    if (event) event.preventDefault();
    try {
      await fetch(window.API_URL + '/api/v1/seguridad/logout', {
        method: 'GET',
        credentials: 'include'
      });
    } catch (e) {
      console.error('Error al cerrar sesión:', e);
    }
    // El carrito vive en el navegador: sin esto lo hereda el próximo usuario
    localStorage.removeItem('wteu_carrito');
    window.location.href = '../../Seguridad/SeguridadPages/SeguridadLogin.html';
  };
})();
