// =============================================================================
// Pedidos/PedidosComponents/PedidosHeader.js
// Header único de las páginas de cliente (tienda, login, registro, cancelación).
// Se incluye al principio del <body> y se inserta en ese mismo lugar, para que
// aparezca junto con la página. Las páginas de admin tienen su propio menú.
// =============================================================================

(function () {
  'use strict';

  const PEDIDOS = '/Pedidos/PedidosPages/';
  const LOGIN   = '/Seguridad/SeguridadPages/SeguridadLogin.html';

  const actual = href => window.location.pathname === href ? 'aria-current="page"' : '';
  const estilo = 'text-white opacity-80 hover:opacity-100 hover:text-secondary-fixed transition-colors duration-200 aria-[current=page]:opacity-100 aria-[current=page]:text-secondary-fixed';
  const icono  = (href, nombre, titulo, extra = '') => `
    <a href="${href}" ${actual(href)} title="${titulo}" aria-label="${titulo}" class="relative p-2 flex ${estilo}" ${extra}>
      <span translate="no" class="material-symbols-outlined">${nombre}</span>`;

  document.currentScript.insertAdjacentHTML('afterend', `
  <header class="fixed top-0 left-0 w-full z-50 bg-black">
    <nav class="max-w-7xl mx-auto w-full h-16 flex justify-between items-center px-margin-mobile md:px-margin-desktop">
      <div class="flex items-center gap-1">
        ${actual(PEDIDOS + 'PedidosCatalogo.html') && `
        <button type="button" id="headerFiltros" title="Filtros" aria-label="Filtros" aria-controls="menuFiltros" aria-expanded="false" class="lg:hidden -ml-2 p-2 ${estilo}">
          <span translate="no" class="material-symbols-outlined block">menu</span>
        </button>`}
        <a href="${PEDIDOS}PedidosCatalogo.html" translate="no" class="text-white font-headline-md text-lg leading-none sm:text-headline-md font-extrabold tracking-tighter whitespace-nowrap">TOWN <span class="block sm:inline text-[11px] sm:text-[length:inherit]">ESTILO URBANO</span></a>
      </div>
      <div class="flex items-center sm:gap-2">
        ${icono(PEDIDOS + 'PedidosCatalogo.html', 'storefront', 'Catálogo')}</a>
        ${icono(PEDIDOS + 'PedidosMisPedidos.html', 'receipt_long', 'Mis pedidos')}</a>
        ${icono(LOGIN, 'person', 'Ingresar', 'id="headerIngresar"')}</a>
        <button type="button" id="headerSalir" hidden title="Salir" aria-label="Salir" onclick="cerrarSesionAdmin(event)" class="p-2 ${estilo}">
          <span translate="no" class="material-symbols-outlined block">logout</span>
        </button>
        ${icono(PEDIDOS + 'PedidosCarrito.html', 'shopping_bag', 'Carrito')}
          <span id="headerBadge" class="absolute top-0 right-0 bg-secondary-fixed text-on-secondary-fixed text-[10px] font-bold px-1 rounded-full"></span>
        </a>
      </div>
    </nav>
  </header>`);

  // Cantidad de artículos: las páginas la llaman cada vez que cambia el carrito
  window.actualizarBadgeCarrito = function () {
    let items = [];
    try { items = JSON.parse(localStorage.getItem('wteu_carrito')) || []; } catch { /* carrito ilegible: se muestra vacío */ }
    document.getElementById('headerBadge').textContent = items.reduce((s, i) => s + i.cantidad, 0) || '';
  };
  window.actualizarBadgeCarrito();
  window.addEventListener('carrito-sincronizado', window.actualizarBadgeCarrito);

  // Con sesión iniciada se ofrece Salir en lugar de Ingresar (config.js se carga después)
  document.addEventListener('DOMContentLoaded', async () => {
    const resp = await fetch(`${window.API_URL}/api/v1/seguridad/me`, { credentials: 'include' }).catch(() => null);
    if (!resp?.ok) return;
    window.usarCarritoDe((await resp.json()).usuario.id); // sesiones abiertas antes de guardar el dueño
    window.actualizarBadgeCarrito();
    window.sincronizarCarrito();
    document.getElementById('headerIngresar').style.display = 'none';
    document.getElementById('headerSalir').hidden = false;
  });
})();
