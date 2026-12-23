'use strict';

// =============================================================================
// Pedidos/PedidosComponents/PedidosVentaManual.js
// Ventana del panel para registrar un pedido hecho fuera de la tienda (ej. por
// WhatsApp), pendiente o ya cobrado (CU-013 + CU-020).
// Necesita PedidosProductoCard.js cargado antes (esPersonalizado).
// cross-module: lo guarda Pagos, que crea el pedido y, si ya se cobró, su pago.
// =============================================================================

// Lo que hace falta para armar un pedido: mismas claves que PREPARACION en PedidosServices.js
const PREPARACION = { ropa_base: 'Ropa base', dtf: 'DTF impreso', disenos: 'Diseños' };

/**
 * @param {HTMLElement} boton     - Abre la ventana
 * @param {Function}    escHtml   - Función de escape (pasada desde el caller)
 * @param {Function}    alGuardar - Se llama después de registrar el pedido
 */
function iniciarVentaManual(boton, escHtml, alGuardar) {
  const etiqueta = 'font-label-sm text-[11px] text-on-surface-variant';
  const campo    = 'w-full mt-1 border border-outline-variant rounded px-2 py-1.5 bg-surface-container-lowest text-base text-on-surface';

  document.body.insertAdjacentHTML('beforeend', `
  <dialog id="dialogoVenta" class="w-[calc(100%-2rem)] max-w-2xl max-h-[90dvh] p-0 rounded-lg shadow-xl bg-surface-container-lowest backdrop:bg-black/30" aria-labelledby="ventaTitulo">
    <form class="p-4 sm:p-6 flex flex-col gap-4">
      <div>
        <h2 id="ventaTitulo" class="font-headline-md text-xl font-semibold text-primary">Registrar pedido</h2>
        <p class="text-sm text-on-surface-variant">Para pedidos por WhatsApp o en persona.</p>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label class="${etiqueta}">Cliente *<input name="nombre_cliente" required maxlength="150" class="${campo}"></label>
        <label class="${etiqueta}">WhatsApp<input name="whatsapp" type="tel" maxlength="30" class="${campo}"></label>
        <label class="${etiqueta}">Correo<input name="email" type="email" maxlength="150" class="${campo}"></label>
        <label class="${etiqueta}">Dirección de envío<input name="direccion" class="${campo}"></label>
      </div>
      <div id="ventaItems" class="flex flex-col gap-3"></div>
      <button type="button" id="ventaAgregar" class="self-start flex items-center gap-1 py-2 font-label-sm text-label-sm uppercase text-primary underline">
        <span translate="no" class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>Agregar otro producto
      </button>
      <fieldset class="flex flex-wrap gap-x-5 gap-y-1">
        <legend class="${etiqueta} mb-1">¿Qué está listo? Lo que no tildes queda como faltante</legend>
        ${Object.entries(PREPARACION).map(([clave, texto]) => `
        <label class="flex items-center gap-2 py-1 text-sm text-primary"><input type="checkbox" name="preparacion" value="${clave}" class="w-5 h-5 rounded border-outline text-secondary focus:ring-secondary">${texto}</label>`).join('')}
      </fieldset>
      <label class="${etiqueta}">Anotaciones<textarea name="notas" rows="2" maxlength="1000" class="${campo}"></textarea></label>
      <p class="flex justify-between items-center font-semibold text-primary text-lg">Total <span id="ventaTotal" aria-live="polite"></span></p>
      <fieldset>
        <legend class="${etiqueta} mb-1">Estado del pedido</legend>
        <div class="flex gap-3">
          <label class="relative flex-1 cursor-pointer">
            <input type="radio" name="estado" value="pendiente" checked class="peer sr-only">
            <span class="block text-center py-2 rounded border border-outline-variant text-on-surface-variant peer-checked:bg-secondary peer-checked:border-secondary peer-checked:text-on-secondary peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-secondary"><strong class="block text-sm">Pendiente</strong><span class="text-xs">Todavía no pagó</span></span>
          </label>
          <label class="relative flex-1 cursor-pointer">
            <input type="radio" name="estado" value="confirmado" class="peer sr-only">
            <span class="block text-center py-2 rounded border border-outline-variant text-on-surface-variant peer-checked:bg-secondary peer-checked:border-secondary peer-checked:text-on-secondary peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-secondary"><strong class="block text-sm">Confirmado</strong><span class="text-xs">Ya pagó</span></span>
          </label>
        </div>
      </fieldset>
      <label class="${etiqueta}" hidden>¿Cómo pagó? * (suma a las ventas del mes)
        <select name="metodo" class="${campo} pr-8">
          <option value="">Elegí una opción</option>
          <option value="transferencia">Transferencia</option>
          <option value="efectivo">Efectivo</option>
        </select>
      </label>
      <p id="ventaError" class="text-error text-sm" role="alert"></p>
      <div class="flex gap-3">
        <button type="button" id="ventaCancelar" class="flex-1 py-3 border border-outline-variant rounded font-label-sm text-label-sm uppercase text-on-surface-variant">Cancelar</button>
        <button type="submit" class="flex-1 py-3 bg-primary text-on-primary rounded font-label-sm text-label-sm uppercase disabled:opacity-50">Registrar</button>
      </div>
    </form>
  </dialog>`);

  const dialogo = document.getElementById('dialogoVenta');
  const form    = dialogo.querySelector('form');
  const filas   = document.getElementById('ventaItems');
  const error   = document.getElementById('ventaError');
  let productos = null;

  const unicos = valores => [...new Set(valores.filter(Boolean))];
  const de     = (fila, nombre) => fila.querySelector(`[data-campo="${nombre}"]`);

  // Color y talle se pueden dejar en "Varios": en las tandas se aclara en el detalle
  function llenar(select, valores) {
    select.innerHTML = (valores.length > 1 ? '<option value="">Varios</option>' : '') +
      valores.map(v => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join('');
    select.parentElement.hidden = valores.length === 0;
  }

  function mostrarTotal() {
    const total = [...filas.children].reduce((s, f) => s + Number(de(f, 'precio').value) * Number(de(f, 'cantidad').value), 0);
    document.getElementById('ventaTotal').textContent = `$${total.toFixed(2)}`;
    filas.querySelectorAll('[data-quitar]').forEach(b => { b.hidden = filas.children.length === 1; });
  }

  function agregarFila() {
    filas.insertAdjacentHTML('beforeend', `
    <fieldset class="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 border border-outline-variant rounded min-w-0">
      <label class="${etiqueta} col-span-2 sm:col-span-4">Producto
        <select data-campo="producto" class="${campo} pr-8">
          <option value="">Otro (lo describo abajo)</option>
          ${productos.map(p => `<option value="${p.id}">${escHtml(p.nombre)}</option>`).join('')}
        </select>
      </label>
      <label class="${etiqueta} col-span-2 sm:col-span-4"><span data-texto-detalle>Descripción *</span><input data-campo="detalle" required maxlength="90" placeholder="Ej: buzos negros, 3 M y 2 L, logo al frente" class="${campo}"></label>
      <label class="${etiqueta}" hidden>Color<select data-campo="color" class="${campo} pr-8"></select></label>
      <label class="${etiqueta}" hidden>Talle<select data-campo="talle" class="${campo} pr-8"></select></label>
      <label class="${etiqueta}">Cantidad *<input data-campo="cantidad" type="number" min="1" step="1" value="1" required class="${campo}"></label>
      <label class="${etiqueta}">Precio c/u $ *<input data-campo="precio" type="number" min="0.01" step="0.01" required class="${campo}"></label>
      <button type="button" data-quitar class="col-span-2 sm:col-span-4 justify-self-start py-1 text-sm text-error underline">Quitar producto</button>
    </fieldset>`);
    mostrarTotal();
  }

  filas.addEventListener('change', e => {
    const fila = e.target.closest('fieldset');
    const variantes = productos.find(p => String(p.id) === de(fila, 'producto').value)?.variantes || [];
    if (e.target === de(fila, 'producto')) {
      const precio = Number(productos.find(p => String(p.id) === e.target.value)?.precio);
      de(fila, 'detalle').required = !e.target.value;
      fila.querySelector('[data-texto-detalle]').textContent = e.target.value ? 'Detalle (diseño, talles)' : 'Descripción *';
      de(fila, 'precio').value = precio || '';
      llenar(de(fila, 'color'), unicos(variantes.map(v => v.color)));
    }
    if (['producto', 'color'].includes(e.target.dataset.campo)) {
      const color = de(fila, 'color').value;
      llenar(de(fila, 'talle'), unicos(variantes.filter(v => !color || v.color === color).map(v => v.talle)));
    }
    mostrarTotal();
  });
  filas.addEventListener('input', mostrarTotal);
  filas.addEventListener('click', e => {
    if (!e.target.closest('[data-quitar]')) return;
    e.target.closest('fieldset').remove();
    mostrarTotal();
  });
  document.getElementById('ventaAgregar').addEventListener('click', agregarFila);

  // Confirmado es que ya se cobró: hace falta saber cómo
  function pedirMetodo() {
    const cobrado = form.elements.estado.value === 'confirmado';
    form.elements.metodo.required = cobrado;
    form.elements.metodo.parentElement.hidden = !cobrado;
  }
  form.addEventListener('change', e => { if (e.target.name === 'estado') pedirMetodo(); });

  // Al cerrar sin registrar no se borra lo cargado: al volver a abrir sigue ahí
  document.getElementById('ventaCancelar').addEventListener('click', () => dialogo.close());
  window.cerrarAlTocarFuera(dialogo, () => dialogo.close());

  boton.addEventListener('click', async () => {
    boton.disabled = true;
    try {
      if (!productos) {
        const resp = await fetch(`${window.API_URL}/api/v1/pedidos/productos`);
        if (!resp.ok) throw new Error();
        // Solo personalizados, con los sets al final; lo demás se describe en "Otro"
        const esSet = p => /^set\b/i.test(p.nombre);
        productos = (await resp.json()).productos.filter(esPersonalizado)
          .sort((a, b) => esSet(a) - esSet(b) || a.nombre.localeCompare(b.nombre, 'es'));
        agregarFila();
      }
      dialogo.showModal();
    } catch {
      productos = null;
      alert('No se pudieron cargar los productos. Probá de nuevo.');
    } finally {
      boton.disabled = false;
    }
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const datos = new FormData(form);
    const preparacion = datos.getAll('preparacion');
    datos.delete('preparacion');
    const { metodo, estado, ...datosCliente } = Object.fromEntries([...datos].map(([k, v]) => [k, v.trim()]));
    error.textContent = '';
    btn.disabled = true;
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pagos/admin/venta`, {
        method:      'POST',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({
          datosCliente,
          metodo,
          estado,
          preparacion,
          items: [...filas.children].map(f => ({
            producto_id:     Number(de(f, 'producto').value) || null,
            detalle:         de(f, 'detalle').value.trim(),
            color:           de(f, 'color').value || null,
            talle:           de(f, 'talle').value || null,
            cantidad:        Number(de(f, 'cantidad').value),
            precio_unitario: Number(de(f, 'precio').value),
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'No se pudo registrar el pedido');
      form.reset();
      pedirMetodo();
      filas.innerHTML = '';
      agregarFila();
      dialogo.close();
      alGuardar();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
}
