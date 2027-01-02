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
    <link rel="icon" href="/imagenes/app/town-192.png">
    <link rel="apple-touch-icon" href="/imagenes/app/town-180.png">
    <meta name="apple-mobile-web-app-title" content="Town">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="theme-color" content="#000000">`);

  // ── Carrito (CU-010) ─────────────────────────────────────────────────────
  // Las páginas usan la copia del navegador (wteu_carrito). Con sesión, esa copia se
  // sincroniza con la cuenta para ver el mismo carrito en cualquier dispositivo.
  // wteu_carrito_sync: 'ok' = igual a la cuenta · 'guardar' = hay cambios sin subir ·
  // vacío = recién ingresó, hay que sumar lo de este navegador a lo de la cuenta.
  const leerCarrito = clave => {
    try { return JSON.parse(localStorage.getItem(clave)) || []; } catch { return []; }
  };
  const sumarCarritos = (base, otros) => [...base, ...otros.filter(o =>
    !base.some(b => b.producto_id === o.producto_id && (b.color || null) === (o.color || null) && (b.talle || null) === (o.talle || null)))];

  // Al cambiar de usuario se aparta el carrito del anterior, si no llegó a subirse, y lo
  // que se cargó sin sesión se suma al del que ingresa.
  window.usarCarritoDe = function (usuarioId) {
    const nuevo = String(usuarioId);
    const dueno = localStorage.getItem('wteu_carrito_dueno') || '';
    if (nuevo === dueno) return;

    let actual = leerCarrito('wteu_carrito');
    if (dueno) {
      if (localStorage.getItem('wteu_carrito_sync') !== 'ok') localStorage.setItem('wteu_carrito_' + dueno, JSON.stringify(actual));
      actual = [];
    }
    localStorage.setItem('wteu_carrito', JSON.stringify(sumarCarritos(nuevo ? leerCarrito('wteu_carrito_' + nuevo) : [], actual)));
    localStorage.setItem('wteu_carrito_dueno', nuevo);
    localStorage.removeItem('wteu_carrito_sync');
    if (nuevo) localStorage.removeItem('wteu_carrito_' + nuevo);
  };

  async function sincronizar(soloCambios) {
    const dueno  = localStorage.getItem('wteu_carrito_dueno');
    const estado = localStorage.getItem('wteu_carrito_sync');
    if (!dueno || (soloCambios && estado === 'ok')) return;

    const ruta   = `${window.API_URL}/api/v1/pedidos/carrito`;
    const antes  = localStorage.getItem('wteu_carrito');
    // Si mientras tanto cambió el carrito o el usuario, esta respuesta ya no sirve
    const cambio = () => localStorage.getItem('wteu_carrito') !== antes || localStorage.getItem('wteu_carrito_dueno') !== dueno;
    let items = leerCarrito('wteu_carrito');

    if (estado !== 'guardar') {
      const resp = await fetch(ruta, { credentials: 'include' });
      if (!resp.ok || cambio()) return;
      const cuenta = (await resp.json()).items;
      items = estado === 'ok' ? cuenta : sumarCarritos(cuenta, items);
    }
    if (estado !== 'ok') {
      const resp = await fetch(ruta, {
        method: 'POST', credentials: 'include', keepalive: true, // termina aunque se cambie de página
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }),
      });
      if (!resp.ok) return;
    }
    if (cambio()) return;
    localStorage.setItem('wteu_carrito', JSON.stringify(items));
    localStorage.setItem('wteu_carrito_sync', 'ok');
    window.dispatchEvent(new Event('carrito-sincronizado'));
  }

  // De a una por vez. Sin conexión no pasa nada: queda la copia del navegador y se sube después
  let cola = Promise.resolve();
  window.sincronizarCarrito = (soloCambios = false) => (cola = cola.then(() => sincronizar(soloCambios)).catch(() => {}));

  // Las páginas la llaman después de cada cambio en el carrito
  window.guardarCarritoEnCuenta = function () {
    if (localStorage.getItem('wteu_carrito_sync') === 'ok') localStorage.setItem('wteu_carrito_sync', 'guardar');
    window.sincronizarCarrito(true);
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
