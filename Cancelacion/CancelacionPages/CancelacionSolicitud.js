'use strict';

// =============================================================================
// Cancelacion/CancelacionPages/CancelacionSolicitud.js
// Lógica frontend para solicitar la cancelación de un pedido (CU-020).
// =============================================================================

(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const pedidoId = urlParams.get('id');

  // Si no hay ID de pedido, redirigir
  if (!pedidoId) {
    window.location.href = '../../Pedidos/PedidosPages/PedidosMisPedidos.html';
    return;
  }

  // ── Referencias al DOM ────────────────────────────────────────────────────
  const btnConfirmar = document.querySelector('#cancelModal button.bg-primary');
  const txtMotivo = document.querySelector('#cancelModal textarea');
  const headerPedido = document.querySelector('h2.font-headline-lg');

  // Actualizar el título con el ID real
  if (headerPedido) {
    headerPedido.textContent = `Pedido #${pedidoId}`;
  }

  // ── Datos del pedido (CU-012) ─────────────────────────────────────────────
  const escHtml = str => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  async function cargarPedido() {
    const listaItems = document.getElementById('pedidoItems');
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/${encodeURIComponent(pedidoId)}`, { credentials: 'include' });
      if (resp.status === 401) {
        window.location.href = '../../Seguridad/SeguridadPages/SeguridadLogin.html';
        return;
      }
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'No se pudo cargar el pedido');
      const p = data.pedido;

      document.getElementById('pedidoEstado').textContent = p.estado === 'en_preparacion' ? 'En preparación' : p.estado;
      document.getElementById('pedidoFecha').textContent = `Realizado el ${new Date(p.creado_en).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
      document.getElementById('pedidoDireccion').textContent = p.direccion || 'A convenir';
      document.querySelectorAll('[data-total]').forEach(el => { el.textContent = `$${Number(p.total).toFixed(2)}`; });
      listaItems.innerHTML = p.items.map(i => `
        <div class="flex gap-6 items-start">
          <img src="${escHtml(i.imagen_url || 'https://placehold.co/96x128/eceef0/45464c?text=Producto')}" alt="${escHtml(i.nombre_producto)}" class="w-24 h-32 object-cover bg-surface-container flex-shrink-0">
          <div class="flex-grow flex flex-col md:flex-row md:justify-between md:items-start gap-2">
            <div>
              <h4 class="font-body-lg text-body-lg font-semibold text-primary">${escHtml(i.nombre_producto)}</h4>
              <p class="font-label-sm text-label-sm text-on-surface-variant mt-1">${[i.color, i.talle].filter(Boolean).map(escHtml).join(' · ')}</p>
              <p class="font-body-md text-body-md mt-2">${i.cantidad} unidad${i.cantidad === 1 ? '' : 'es'}</p>
            </div>
            <div class="font-label-sm text-label-sm font-bold text-primary">$${Number(i.subtotal).toFixed(2)}</div>
          </div>
        </div>`).join('');
    } catch (err) {
      console.error('[CancelacionSolicitud]', err);
      listaItems.textContent = err.message;
    }
  }
  cargarPedido();

  // ── Solicitar cancelación (CU-020) ────────────────────────────────────────
  btnConfirmar?.addEventListener('click', async (e) => {
    e.preventDefault();
    const originalText = btnConfirmar.textContent;
    btnConfirmar.textContent = 'Enviando...';
    btnConfirmar.disabled = true;

    try {
      const resp = await fetch(`${window.API_URL}/api/v1/cancelacion/${pedidoId}/solicitar`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: txtMotivo ? txtMotivo.value : '' })
      });
      const data = await resp.json();

      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403) {
          window.location.href = '../../Seguridad/SeguridadPages/SeguridadLogin.html';
          return;
        }
        throw new Error(data.mensaje || 'Error al solicitar cancelación');
      }

      alert('Solicitud enviada correctamente. Será revisada a la brevedad.');
      window.location.href = '../../Pedidos/PedidosPages/PedidosMisPedidos.html';

    } catch (err) {
      alert(`Error: ${err.message}`);
      btnConfirmar.textContent = originalText;
      btnConfirmar.disabled = false;
    }
  });

})();
