// =============================================================================
// Pedidos/PedidosPages/PedidosAdminListado.js
// JS de página — CU-013 (listar pedidos admin) + CU-014 (cambiar estado).
// Implementa los 3 tabs (Esta semana / Este mes / Todos) y búsqueda.
// Reemplaza el script inline de Stitch (micro-interacciones de demo).
// =============================================================================

(function () {
  'use strict';

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ── Diagrama de estados (validación del lado cliente) ─────────────────────
  const ESTADOS_DISPLAY = {
    pendiente:      { label: 'Pendiente',      badge: 'bg-surface-variant text-on-surface-variant border-outline-variant' },
    confirmado:     { label: 'Confirmado',     badge: 'bg-secondary-fixed text-on-secondary-fixed border-secondary-fixed-dim' },
    en_preparacion: { label: 'En Preparación', badge: 'bg-secondary-fixed text-on-secondary-fixed border-secondary-fixed-dim' },
    enviado:        { label: 'Enviado',        badge: 'bg-primary text-on-primary border-transparent' },
    entregado:      { label: 'Entregado',      badge: 'bg-secondary-fixed text-on-secondary-fixed border-secondary-fixed-dim' },
    cancelado:      { label: 'Cancelado',      badge: 'bg-error-container text-on-error-container border-error' },
  };

  // ── CU-014 — Los estados avanzan de a uno; cancelar va aparte ─────────────
  const PASOS = ['pendiente', 'confirmado', 'en_preparacion', 'enviado', 'entregado'];
  const siguienteEstado = estado => PASOS[PASOS.indexOf(estado) + 1];

  function recorridoEstados(estado) {
    const actual = PASOS.indexOf(estado);
    return `
      <ol class="flex items-start w-full overflow-x-auto" aria-label="Recorrido del pedido">
        ${PASOS.map((paso, i) => `
        <li class="flex-1 min-w-0 text-center" ${i === actual ? 'aria-current="step"' : ''}>
          <div class="flex items-center">
            <span class="flex-1 h-0.5 ${i === 0 ? 'bg-transparent' : i <= actual ? 'bg-secondary' : 'bg-outline-variant'}"></span>
            <span class="w-7 h-7 shrink-0 rounded-full border-2 flex items-center justify-center text-[11px] font-bold ${
              i <= actual ? 'bg-secondary border-secondary text-on-secondary'
              : 'bg-surface-container-lowest border-outline-variant text-on-surface-variant'}">${
              i <= actual ? '<span translate="no" class="material-symbols-outlined text-[16px]">check</span>' : i + 1}</span>
            <span class="flex-1 h-0.5 ${i === PASOS.length - 1 ? 'bg-transparent' : i < actual ? 'bg-secondary' : 'bg-outline-variant'}"></span>
          </div>
          <span class="block mt-1 text-[10px] tracking-tighter sm:tracking-normal sm:text-[11px] leading-tight ${i === actual ? 'font-bold text-primary' : 'text-on-surface-variant'}">${ESTADOS_DISPLAY[paso].label}</span>
        </li>`).join('')}
      </ol>`;
  }

  // ── CU-014 — Lo que hace falta para armar el pedido (tildado = listo) ─────
  const casillasPreparacion = p => `
    <fieldset class="flex flex-wrap items-center gap-x-5 gap-y-2" data-id="${p.id}">
      <legend class="font-label-sm text-label-sm text-on-surface-variant uppercase mb-2">¿Qué está listo?</legend>
      ${Object.entries(PREPARACION).map(([clave, texto]) => `
      <label class="flex items-center gap-2 py-1 text-sm text-primary">
        <input type="checkbox" value="${clave}" class="casilla-preparacion w-5 h-5 rounded border-outline text-secondary focus:ring-secondary" ${p.preparacion.includes(clave) ? 'checked' : ''}>${texto}
      </label>`).join('')}
    </fieldset>`;

  // ── Estado de la página ───────────────────────────────────────────────────
  let filtroActual  = null;  // null | 'semana' | 'mes'
  let busquedaActual = '';

  // ── Referencias al DOM del Stitch ─────────────────────────────────────────
  // Tabs: los 3 botones de pestaña (Esta semana / Este mes / Todos)
  const tabBtns    = document.querySelectorAll('button[class*="tab"], nav button, [role="tab"]');
  // Más robusto: buscar por texto
  const allButtons = document.querySelectorAll('button');
  const tabSemana  = [...allButtons].find(b => b.textContent.trim() === 'Esta semana');
  const tabMes     = [...allButtons].find(b => b.textContent.trim() === 'Este mes');
  const tabTodos   = [...allButtons].find(b => b.textContent.trim() === 'Todos los pedidos');

  const inputBusqueda = document.querySelector('input[type="text"]');
  // Lista de pedidos: el div con space-y-6
  const listaPedidos  = document.querySelector('.space-y-6');

  // ── Cargar KPIs del Dashboard (Cross-Module) ──────────────────────────────
  async function cargarKPIs() {
    try {
      const res = await fetch(`${window.API_URL}/api/v1/dashboard`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      
      let pendientes = 0;
      let enPreparacion = 0;
      let enviados = 0;

      data.pedidosPorEstado.forEach(p => {
        if (p.estado === 'pendiente') pendientes = p.cantidad;
        if (p.estado === 'en_preparacion') enPreparacion = p.cantidad;
        if (p.estado === 'enviado') enviados = p.cantidad;
      });

      const elPendientes = document.getElementById('kpiPedidosPendientes');
      const elPreparacion = document.getElementById('kpiPedidosEnPreparacion');
      const elEnviados = document.getElementById('kpiPedidosEnviados');
      const elFacturacion = document.getElementById('kpiPedidosFacturacion');

      if(elPendientes) elPendientes.textContent = pendientes;
      if(elPreparacion) elPreparacion.textContent = enPreparacion;
      if(elEnviados) elEnviados.textContent = enviados;
      
      if(elFacturacion) {
        elFacturacion.textContent = new Intl.NumberFormat('es-AR', {
          style: 'currency', currency: 'ARS', maximumFractionDigits: 0
        }).format(data.ventasMesActual);
      }
    } catch (e) {
      console.error('Error cargando KPIs:', e);
    }
  }

  // ── Renderizar pedidos ────────────────────────────────────────────────────
  function renderizarPedidos(pedidos) {
    if (!listaPedidos) return;

    if (pedidos.length === 0) {
      listaPedidos.innerHTML = `<p class="text-center py-16 text-on-surface-variant font-label-sm">Sin pedidos para mostrar</p>`;
      return;
    }

    listaPedidos.innerHTML = pedidos.map(p => {
      const fecha = new Date(p.creado_en).toLocaleDateString('es-AR', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
      const est = ESTADOS_DISPLAY[p.estado] || ESTADOS_DISPLAY.pendiente;
      const items = Array.isArray(p.items) ? p.items : [];
      const esFinal = p.estado === 'entregado' || p.estado === 'cancelado';

      return `
      <div class="bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden order-card-shadow" data-pedido-id="${p.id}">
        <!-- Header de la card -->
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center px-6 py-4 border-b border-outline-variant gap-3">
          <div>
            <span class="font-label-sm text-label-sm font-bold text-primary">ORD-#${p.id}</span>
            <span class="text-xs text-on-surface-variant ml-3">${fecha}</span>
          </div>
          <div class="flex items-center gap-3 flex-wrap">
            <span class="inline-flex items-center px-2 py-1 rounded-sm text-[10px] font-label-sm font-bold border ${est.badge}">
              ${est.label.toUpperCase()}
            </span>
            <span class="font-headline-md text-headline-md font-bold text-primary">$${Number(p.total).toFixed(2)}</span>
          </div>
        </div>

        <!-- Cuerpo: info del cliente + items -->
        <div class="px-6 py-4 flex flex-col md:flex-row gap-6">
          <div class="flex-1">
            <p class="font-label-sm text-label-sm text-on-surface-variant uppercase mb-2">Cliente</p>
            <p class="font-body-md font-semibold text-primary">${escHtml(p.nombre_cliente)}</p>
            ${p.usuario_login ? `<p class="text-xs text-on-surface-variant">${p.notas ? 'Cargado por ' : ''}@${escHtml(p.usuario_login)}</p>` : ''}
            ${p.whatsapp ? `<p class="text-xs text-on-surface-variant mt-1">📱 ${escHtml(p.whatsapp)}</p>` : ''}
            ${p.email    ? `<p class="text-xs text-on-surface-variant">✉ ${escHtml(p.email)}</p>` : ''}
          </div>
          <div class="flex-1">
            <p class="font-label-sm text-label-sm text-on-surface-variant uppercase mb-2">Ítems (${items.length})</p>
            <div class="space-y-1">
              ${items.map(i => `
              <p class="text-sm text-primary [overflow-wrap:anywhere]">
                <strong>${i.cantidad} ×</strong> ${escHtml(i.nombre_producto)}
                ${i.color || i.talle ? `<span class="text-on-surface-variant">(${[i.color, i.talle].filter(Boolean).map(escHtml).join(' / ')})</span>` : ''}
              </p>`).join('')}
              ${p.notas ? `<p class="text-xs text-on-surface-variant pt-2 [overflow-wrap:anywhere]">${escHtml(p.notas)}</p>` : ''}
            </div>
          </div>
        </div>

        <!-- Footer: recorrido del pedido + próximo paso, y cancelar aparte -->
        <div class="px-6 py-4 border-t border-outline-variant space-y-4">
          ${p.estado === 'cancelado' ? '' : recorridoEstados(p.estado)}
          ${['pendiente', 'confirmado', 'en_preparacion'].includes(p.estado) ? casillasPreparacion(p) : ''}
          ${esFinal ? `
          <p class="font-label-sm text-label-sm text-on-surface-variant italic">${p.estado === 'cancelado' ? 'Pedido cancelado' : 'Pedido finalizado'}</p>` : `
          ${p.estado === 'pendiente' ? '<p class="text-xs text-on-surface-variant">Se confirma solo cuando Mercado Pago aprueba el pago. Si cobraste por transferencia o en efectivo, confirmalo acá.</p>' : ''}
          <div class="flex flex-col sm:flex-row justify-between gap-3">
            <button class="btn-cambiar-estado flex items-center justify-center gap-2 bg-primary text-on-primary font-label-sm text-label-sm uppercase tracking-wider px-4 py-2 rounded hover:opacity-90 transition-opacity disabled:opacity-50"
              data-id="${p.id}" data-total="${p.total}" data-estado="${siguienteEstado(p.estado)}">
              Pasar a ${ESTADOS_DISPLAY[siguienteEstado(p.estado)].label}<span translate="no" class="material-symbols-outlined text-[16px]">arrow_forward</span>
            </button>
            <button class="btn-cambiar-estado flex items-center justify-center gap-2 border border-error text-error font-label-sm text-label-sm uppercase tracking-wider px-4 py-2 rounded hover:bg-error-container transition-colors disabled:opacity-50"
              data-id="${p.id}" data-estado="cancelado">
              <span translate="no" class="material-symbols-outlined text-[16px]">cancel</span>Cancelar pedido
            </button>
          </div>`}
        </div>
      </div>`;
    }).join('');

    // ── Listeners: CU-014 cambiar estado ────────────────────────────────────
    listaPedidos.querySelectorAll('.btn-cambiar-estado').forEach(btn => {
      btn.addEventListener('click', () => btn.dataset.estado === 'confirmado' ? abrirCobro(btn.dataset) : cambiarEstado(btn));
    });
  }

  listaPedidos?.addEventListener('change', async e => {
    if (!e.target.matches('.casilla-preparacion')) return;
    const grupo = e.target.closest('fieldset');
    const listos = [...grupo.querySelectorAll(':checked')].map(c => c.value);
    grupo.disabled = true; // de a un cambio por vez, así no se pisan
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/admin/${grupo.dataset.id}/preparacion`, {
        method:      'PUT',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({ listos }),
      });
      if (!resp.ok) throw new Error((await resp.json()).mensaje);
    } catch (err) {
      e.target.checked = !e.target.checked;
      alert(`No se guardó: ${err.message}`);
    } finally {
      grupo.disabled = false;
    }
  });

  // ── CU-023 — Confirmar a mano = registrar la plata recibida ───────────────
  // cross-module: el pago lo guarda Pagos, que además confirma el pedido
  document.body.insertAdjacentHTML('beforeend', `
  <dialog id="dialogoCobro" class="w-[calc(100%-2rem)] max-w-sm p-0 rounded-lg shadow-xl bg-surface-container-lowest backdrop:bg-black/30" aria-labelledby="cobroTitulo">
    <form class="p-6 flex flex-col gap-4">
      <h2 id="cobroTitulo" class="font-headline-md text-headline-md text-primary"></h2>
      <p class="text-sm text-on-surface-variant">El pedido pasa a Confirmado y <strong id="cobroTotal"></strong> se suman a las ventas del mes. Confirmá solo si ya tenés la plata.</p>
      <label class="font-label-sm text-label-sm text-on-surface-variant">¿Cómo pagó?
        <select id="cobroMetodo" required class="w-full mt-1 border border-outline-variant rounded px-3 py-2 bg-surface-container-lowest text-on-surface">
          <option value="">Elegí una opción</option>
          <option value="transferencia">Transferencia</option>
          <option value="efectivo">Efectivo</option>
        </select>
      </label>
      <p id="cobroError" class="text-error text-sm" role="alert"></p>
      <div class="flex gap-3">
        <button type="button" id="cobroCancelar" class="flex-1 py-3 border border-outline-variant rounded font-label-sm text-label-sm uppercase text-on-surface-variant">Volver</button>
        <button type="submit" class="flex-1 py-3 bg-primary text-on-primary rounded font-label-sm text-label-sm uppercase disabled:opacity-50">Confirmar cobro</button>
      </div>
    </form>
  </dialog>`);
  const dialogoCobro = document.getElementById('dialogoCobro');
  const formCobro    = dialogoCobro.querySelector('form');
  const cobroError   = document.getElementById('cobroError');

  function abrirCobro({ id, total }) {
    formCobro.reset();
    formCobro.dataset.id = id;
    cobroError.textContent = '';
    document.getElementById('cobroTitulo').textContent = `Cobro del pedido #${id}`;
    document.getElementById('cobroTotal').textContent  = `$${Number(total).toFixed(2)}`;
    dialogoCobro.showModal();
  }
  document.getElementById('cobroCancelar').addEventListener('click', () => dialogoCobro.close());
  dialogoCobro.addEventListener('click', e => { if (e.target === dialogoCobro) dialogoCobro.close(); });

  formCobro.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = formCobro.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pagos/admin/manual`, {
        method:      'POST',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({ pedido_id: Number(formCobro.dataset.id), metodo: document.getElementById('cobroMetodo').value }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'No se pudo registrar el cobro');
      dialogoCobro.close();
      cargarKPIs();
      await cargarPedidos();
    } catch (err) {
      cobroError.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  // ── CU-032 — Registrar un pedido hecho fuera de la tienda ────────
  iniciarVentaManual(document.getElementById('btnNuevaVenta'), escHtml, () => { cargarKPIs(); cargarPedidos(); });

  // ── CU-014 — Cambiar estado ───────────────────────────────────────────────
  async function cambiarEstado(btn) {
    const { id: pedidoId, estado: nuevoEstado } = btn.dataset;
    const aviso = nuevoEstado === 'cancelado'
      ? `¿Cancelar el pedido #${pedidoId}? No se puede deshacer. Si ya estaba pago, la devolución la tenés que hacer vos.`
      : `¿Pasar el pedido #${pedidoId} a "${ESTADOS_DISPLAY[nuevoEstado].label}"? No se puede volver atrás.`;
    if (!confirm(aviso)) return;
    btn.disabled = true;

    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/admin/${pedidoId}/estado`, {
        method:      'PUT',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({ estado: nuevoEstado }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'Error al actualizar estado');

      // Recargar la lista para reflejar el nuevo estado
      cargarKPIs();
      await cargarPedidos();
    } catch (err) {
      alert(`Error: ${err.message}`);
      btn.disabled = false;
    }
  }

  // ── CU-013 — Cargar pedidos con filtros ───────────────────────────────────
  async function cargarPedidos() {
    if (!listaPedidos) return;

    listaPedidos.innerHTML = `<p class="py-16 text-center text-on-surface-variant font-label-sm animate-pulse">Cargando pedidos...</p>`;

    try {
      const params = new URLSearchParams();
      if (filtroActual)  params.set('filtro',   filtroActual);
      if (busquedaActual) params.set('busqueda', busquedaActual);

      const resp = await fetch(
        `${window.API_URL}/api/v1/pedidos/admin/listado${params.toString() ? '?' + params : ''}`,
        { credentials: 'include' }
      );

      if (resp.status === 401 || resp.status === 403) {
        window.location.href = '/Seguridad/SeguridadPages/SeguridadLogin.html';
        return;
      }

      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'Error al cargar pedidos');
      renderizarPedidos(data.pedidos || []);
    } catch (err) {
      console.error('[PedidosAdminListado]', err);
      if (listaPedidos) {
        listaPedidos.innerHTML = `<p class="text-center py-16 text-error font-label-sm">${err.message}</p>`;
      }
    }
  }

  // ── Tabs ──────────────────────────────────────────────────────────────────
  function setTabActivo(btn) {
    [tabSemana, tabMes, tabTodos].filter(Boolean).forEach(t => {
      t.classList.remove('bg-primary', 'text-on-primary');
      t.classList.add('text-on-surface-variant');
    });
    if (btn) {
      btn.classList.add('bg-primary', 'text-on-primary');
      btn.classList.remove('text-on-surface-variant');
    }
  }

  tabSemana?.addEventListener('click', () => {
    filtroActual = 'semana';
    setTabActivo(tabSemana);
    cargarPedidos();
  });
  tabMes?.addEventListener('click', () => {
    filtroActual = 'mes';
    setTabActivo(tabMes);
    cargarPedidos();
  });
  tabTodos?.addEventListener('click', () => {
    filtroActual = null;
    setTabActivo(tabTodos);
    cargarPedidos();
  });

  // ── Búsqueda con debounce ─────────────────────────────────────────────────
  let debounceTimer = null;
  inputBusqueda?.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      busquedaActual = inputBusqueda.value;
      cargarPedidos();
    }, 350);
  });

  // ── Sidebar hrefs ─────────────────────────────────────────────────────────
  document.querySelectorAll('aside a, nav a').forEach(a => {
    const texto = a.textContent.trim();
    if (texto === 'Resumen')   a.href = '/Dashboard/DashboardPages/DashboardAdmin.html';
    if (texto === 'Productos') a.href = '/Pedidos/PedidosPages/PedidosAdminProductos.html';
    if (texto === 'Clientes')  a.href = '/Clientes/ClientesPages/ClientesAdminListado.html';
    if (texto === 'Salir') {
      a.href = '#';
      a.addEventListener('click', async (e) => {
        e.preventDefault();
        await fetch(`${window.API_URL}/api/v1/seguridad/logout`, { credentials: 'include' });
        window.location.href = '/Seguridad/SeguridadPages/SeguridadLogin.html';
      });
    }
  });

  // ── Carga inicial (tab "Todos los pedidos" activo por defecto) ────────────
  setTabActivo(tabTodos);
  cargarKPIs();
  cargarPedidos();
})();
