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

  // Cada usuario tiene su carrito: al cambiar de usuario se guarda el del anterior y
  // vuelve el del nuevo. Lo que se cargó sin sesión se suma al del que ingresa.
  // shortcut: se guarda en este navegador, pasarlo a la base para verlo en otro dispositivo
  window.usarCarritoDe = function (usuarioId) {
    const nuevo  = String(usuarioId);
    const dueno  = localStorage.getItem('wteu_carrito_dueno') || '';
    if (nuevo === dueno) return;
    const leer = clave => {
      try { return JSON.parse(localStorage.getItem(clave)) || []; } catch { return []; }
    };

    let actual = leer('wteu_carrito');
    if (dueno) {
      localStorage.setItem('wteu_carrito_' + dueno, JSON.stringify(actual));
      actual = [];
    }
    const carrito = nuevo ? leer('wteu_carrito_' + nuevo) : [];
    actual.forEach(item => {
      if (!carrito.some(i => i.producto_id === item.producto_id && i.color === item.color && i.talle === item.talle)) carrito.push(item);
    });
    localStorage.setItem('wteu_carrito', JSON.stringify(carrito));
    localStorage.setItem('wteu_carrito_dueno', nuevo);
    if (nuevo) localStorage.removeItem('wteu_carrito_' + nuevo);
  };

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
    window.usarCarritoDe('');
    window.location.href = '../../Seguridad/SeguridadPages/SeguridadLogin.html';
  };
})();
