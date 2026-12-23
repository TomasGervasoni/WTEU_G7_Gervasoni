'use strict';

// =============================================================================
// Dashboard/DashboardComponents/DashboardMenu.js
// Barra superior del panel en celular y tablet, con el botón que abre el menú
// lateral. cross-module: la usan todas las páginas del panel (CU-024).
// =============================================================================
(function () {
  const menu = document.querySelector('aside');
  menu.id = 'menuAdmin';

  document.body.insertAdjacentHTML('beforeend', `
  <div class="lg:hidden fixed top-0 inset-x-0 z-40 h-16 px-2 flex items-center gap-2 bg-[#f2f4f6] border-b border-outline-variant">
    <button type="button" id="abrirMenuAdmin" aria-label="Abrir menú" aria-controls="menuAdmin" aria-expanded="false" class="w-11 h-11 flex items-center justify-center text-[#0f1420]">
      <span translate="no" class="material-symbols-outlined" aria-hidden="true">menu</span>
    </button>
    <span class="font-headline-lg text-[18px] font-bold uppercase text-[#0f1420]">Admin</span>
  </div>`);
  window.iniciarMenuLateral(document.getElementById('abrirMenuAdmin'), menu);
})();
