'use strict';

// =============================================================================
// Pedidos/PedidosComponents/PedidosInstalar.js
// Aviso del catálogo para instalar la tienda como aplicación (CU-009).
// Android y computadora: el navegador avisa que se puede instalar.
// iPhone y iPad: Apple no permite un botón, se explica cómo hacerlo.
// =============================================================================
(function () {
  const CERRADO = 'wteu_instalar_cerrado';
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (instalada || localStorage.getItem(CERRADO)) return;

  // flecha: [posición, ícono] que señala el botón del navegador; si va abajo, el aviso sube para dejarle lugar
  function mostrar(texto, alInstalar, flecha) {
    const abajo = flecha && flecha[1] === 'arrow_downward';
    document.body.insertAdjacentHTML('beforeend', `
    <div id="avisoInstalar" role="region" aria-label="Instalar la aplicación" class="fixed bottom-4 inset-x-4 sm:left-auto sm:w-96 z-40 flex items-center gap-3 p-3 bg-surface-container-lowest border border-outline-variant rounded-lg shadow-xl"${abajo ? ' style="bottom:64px"' : ''}>
      ${flecha ? `<span id="flechaInstalar" translate="no" aria-hidden="true" class="material-symbols-outlined fixed pointer-events-none animate-pulse bg-primary text-on-primary rounded-full p-2" style="z-index:60;font-size:28px;${flecha[0]}">${flecha[1]}</span>` : ''}
      <img src="/imagenes/app/town-192.png" alt="" class="w-12 h-12 rounded-lg shrink-0">
      <p class="flex-1 text-sm text-primary">${texto}</p>
      ${alInstalar ? '<button type="button" id="btnInstalar" class="px-4 py-3 bg-primary text-on-primary rounded text-label-sm font-label-sm uppercase">Instalar</button>' : ''}
      <button type="button" id="btnCerrarInstalar" aria-label="Cerrar" class="p-2 text-on-surface-variant"><span translate="no" class="material-symbols-outlined block" aria-hidden="true">close</span></button>
    </div>`);
    const aviso = document.getElementById('avisoInstalar');
    document.getElementById('btnCerrarInstalar').addEventListener('click', () => {
      localStorage.setItem(CERRADO, '1');
      aviso.remove();
    });
    document.getElementById('btnInstalar')?.addEventListener('click', () => { aviso.remove(); alInstalar(); });
  }

  const ua = navigator.userAgent;
  if (/iphone|ipad/i.test(ua)) {
    // Safari 26 y posteriores dicen su versión en "Version/26"; Chrome, Firefox y Edge de iPhone no la traen
    const safari = Number((ua.match(/Version\/(\d+)/) || [])[1]);
    const pasos = ' y después <strong>Agregar a inicio</strong>.';
    const flecha = f => /iphone/i.test(ua) ? f : null; // en iPad los botones están arriba
    if (/Instagram|FBAN|FBAV/.test(ua)) {
      mostrar('Para usar la tienda como app, abrila en <strong>Safari</strong>: tocá los tres puntos de arriba y elegí abrir en el navegador.');
    } else if (/CriOS/.test(ua)) {
      mostrar('Usá la tienda como app: tocá <strong>Compartir</strong> arriba a la derecha' + pasos, null, flecha(['top:4px;right:8px', 'arrow_upward']));
    } else if (safari >= 26) {
      mostrar('Usá la tienda como app: tocá los <strong>tres puntos</strong>, después <strong>Compartir</strong>' + pasos, null, flecha(['bottom:4px;right:8px', 'arrow_downward']));
    } else if (safari) {
      mostrar('Usá la tienda como app: tocá <strong>Compartir</strong> abajo' + pasos, null, flecha(['bottom:4px;left:calc(50% - 22px)', 'arrow_downward']));
    } else {
      mostrar('Usá la tienda como app: tocá <strong>Compartir</strong>' + pasos);
    }
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    if (!document.getElementById('avisoInstalar')) mostrar('Instalá la tienda como app.', () => e.prompt());
  });
})();
