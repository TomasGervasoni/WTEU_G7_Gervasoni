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

  // Aplicación instalable: todas las páginas cargan este archivo, así van en un solo lugar
  document.head.insertAdjacentHTML('beforeend', `
    <link rel="manifest" href="/imagenes/app/manifest.webmanifest">
    <link rel="icon" href="/imagenes/app/icono-192.png">
    <link rel="apple-touch-icon" href="/imagenes/app/icono-180.png">
    <meta name="apple-mobile-web-app-title" content="Town">
    <meta name="theme-color" content="#000000">`);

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

  // Menú lateral desplegable en celular y tablet (panel admin y filtros del catálogo).
  // En pantallas grandes (lg) el menú queda siempre visible por sus clases.
  window.iniciarMenuLateral = function (boton, menu) {
    const fondo = document.createElement('div');
    fondo.className = 'hidden lg:hidden fixed inset-0 z-[55] bg-black/40';
    document.body.append(fondo);

    const abrir = abierto => {
      menu.classList.toggle('-translate-x-full', !abierto);
      menu.classList.toggle('invisible', !abierto);
      fondo.classList.toggle('hidden', !abierto);
      boton.setAttribute('aria-expanded', abierto);
      (abierto ? menu.querySelector('a, button') : boton).focus();
    };
    boton.addEventListener('click', () => abrir(true));
    fondo.addEventListener('click', () => abrir(false));
    menu.querySelectorAll('[data-cerrar-menu]').forEach(b => b.addEventListener('click', () => abrir(false)));
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && boton.getAttribute('aria-expanded') === 'true') abrir(false);
    });
  };

  // Cierra un modal al tocar el fondo. El toque tiene que empezar en el fondo: si se
  // selecciona texto adentro y se suelta afuera, no se cierra.
  window.cerrarAlTocarFuera = function (modal, cerrar) {
    let empezoAfuera = false;
    modal.addEventListener('pointerdown', e => { empezoAfuera = e.target === modal; });
    modal.addEventListener('click', e => { if (empezoAfuera && e.target === modal) cerrar(); });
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
