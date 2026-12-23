'use strict';

// =============================================================================
// Dashboard/DashboardComponents/DashboardAvisos.js
// Botón para activar o desactivar los avisos de cobros en este dispositivo.
// cross-module: las suscripciones las guarda Pagos (CU-023).
// =============================================================================
(async function () {
  const boton = document.getElementById('btnAvisos');
  const texto = boton.querySelector('[data-texto]');
  const API   = `${window.API_URL}/api/v1/pagos/admin/avisos`;

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    // En iPhone los avisos existen solo dentro de la app instalada
    if (/iphone|ipad/i.test(navigator.userAgent)) {
      boton.hidden = false;
      boton.addEventListener('click', () => alert('En iPhone primero instalá la app: tocá Compartir y "Agregar a inicio". Después abrila desde el ícono y activá los avisos.'));
    }
    return;
  }

  const enviar = (method, endpoint) => fetch(API, {
    method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint }),
  }).then(async r => { if (!r.ok) throw new Error((await r.json()).mensaje); });
  const mostrar = activo => {
    texto.textContent = activo ? 'Avisos de cobros activados' : 'Avisarme cuando entre plata';
    boton.setAttribute('aria-pressed', activo);
  };

  const registro = await navigator.serviceWorker.register('/Dashboard/DashboardComponents/DashboardAvisosSW.js');
  let suscripcion = await registro.pushManager.getSubscription();
  mostrar(!!suscripcion);
  boton.hidden = false;

  boton.addEventListener('click', async () => {
    boton.disabled = true;
    try {
      if (suscripcion) {
        await enviar('DELETE', suscripcion.endpoint);
        await suscripcion.unsubscribe();
        suscripcion = null;
      } else {
        if (await Notification.requestPermission() !== 'granted') {
          throw new Error('Los avisos están bloqueados. Permitilos desde la configuración del navegador para este sitio.');
        }
        const { clave } = await (await fetch(API, { credentials: 'include' })).json();
        const nueva = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
        try {
          await enviar('POST', nueva.endpoint);
        } catch (err) {
          await nueva.unsubscribe(); // si no se guardó, que no figure como activado
          throw err;
        }
        suscripcion = nueva;
      }
      mostrar(!!suscripcion);
    } catch (err) {
      alert(err.message || 'No se pudieron cambiar los avisos');
    } finally {
      boton.disabled = false;
    }
  });
})();
