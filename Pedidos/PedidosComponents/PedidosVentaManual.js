'use strict';

// =============================================================================
// Pedidos/PedidosComponents/PedidosVentaManual.js
// Ventana del panel para registrar un pedido hecho fuera de la tienda (ej. por
// WhatsApp) y para editar cualquier pedido, con su seña, sus pagos y el envío (CU-032, CU-038).
// Necesita PedidosProductoCard.js cargado antes (esPersonalizado).
// cross-module: lo guarda Pagos, junto con la seña y los pagos.
// =============================================================================

// Lo que hace falta para armar un pedido: mismas claves que PREPARACION en PedidosServices.js
const PREPARACION = { ropa_base: 'Ropa base', dtf: 'DTF impreso', disenos: 'Diseños' };

const cobradoDe = pedido => pedido.cobros.reduce((s, c) => s + (c.pagado ? Number(c.monto) : 0), 0);
const pesos = n => Number(n).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

/**
 * Devuelve la función que abre la ventana para editar un pedido del listado.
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
      <fieldset id="ventaPreparacion" class="flex flex-wrap gap-x-5 gap-y-1">
        <legend class="${etiqueta} mb-1">¿Qué está listo? Lo que no tildes queda como faltante</legend>
        ${Object.entries(PREPARACION).map(([clave, texto]) => `
        <label class="flex items-center gap-2 py-1 text-sm text-primary"><input type="checkbox" name="preparacion" value="${clave}" class="w-5 h-5 rounded border-outline text-secondary focus:ring-secondary">${texto}</label>`).join('')}
      </fieldset>
      <label class="${etiqueta}">Anotaciones<textarea name="notas" rows="2" maxlength="1000" class="${campo}"></textarea></label>
      <fieldset class="min-w-0">
        <legend class="${etiqueta} mb-1">Seña y pagos (lo cobrado suma a las ventas del mes)</legend>
        <div id="ventaCobros" class="flex flex-col gap-3"></div>
        <button type="button" id="ventaSaldo" class="mt-2 flex items-center gap-1 py-2 font-label-sm text-label-sm uppercase text-primary underline">
          <span translate="no" class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>Cargar el saldo
        </button>
      </fieldset>
      <fieldset id="ventaEnvio" class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 border border-outline-variant rounded min-w-0">
        <label class="${etiqueta} sm:col-span-2">Envío del pedido
          <select data-campo="tipo" class="${campo} pr-8">
            <option value="">Sin definir</option>
            <option value="bonificado">Bonificado (sin cargo)</option>
            <option value="pagar">A pagar por el cliente</option>
          </select>
        </label>
        <label class="${etiqueta}">Importe del envío $ *<input data-campo="monto" type="number" min="0.01" max="9999999" step="0.01" class="${campo}"></label>
        <label class="${etiqueta}">¿Ya lo pagó?<select data-campo="metodo" class="${campo} pr-8"></select></label>
      </fieldset>
      <dl class="grid grid-cols-[1fr_auto] gap-y-1 text-sm text-on-surface-variant" aria-live="polite">
        <dt class="font-semibold text-primary text-lg">Total</dt><dd id="ventaTotal" class="text-right font-semibold text-primary text-lg"></dd>
        <dt>Cobrado</dt><dd id="ventaCobrado" class="text-right"></dd>
        <dt>Falta cobrar</dt><dd id="ventaFalta" class="text-right font-semibold"></dd>
      </dl>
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
  const cobros  = document.getElementById('ventaCobros');
  const envio   = document.getElementById('ventaEnvio');
  let productos = null;
  let editando  = null; // pedido que se está editando; null si es uno nuevo

  const unicos = valores => [...new Set(valores.filter(Boolean))];
  const de     = (fila, nombre) => fila.querySelector(`[data-campo="${nombre}"]`);

  // Color y talle se pueden dejar en "Varios": en las tandas se aclara en el detalle
  function llenar(select, valores) {
    select.innerHTML = (valores.length > 1 ? '<option value="">Varios</option>' : '') +
      valores.map(v => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join('');
    select.parentElement.hidden = valores.length === 0;
  }

  let sinCargar = 0; // lo que falta sumar en seña y pagos para llegar al total
  const pagosMP = () => (editando?.cobros || []).filter(c => c.metodo === 'mercadopago');

  // null = sin definir, 0 = bonificado
  const montoEnvio = () => ({ bonificado: 0, pagar: Number(de(envio, 'monto').value) })[de(envio, 'tipo').value] ?? null;
  // Lo que se guarda como pago. El envío que ya vino incluido en otro pago no va aparte
  const filasCobro = () => [...cobros.querySelectorAll('fieldset'),
    ...(de(envio, 'tipo').value === 'pagar' && de(envio, 'metodo').value !== 'incluido' ? [envio] : [])];

  // incluido: el envío no tiene un pago propio; cubierto: otro pago ya alcanzó para todo el pedido
  const opcionesPago = (metodo, incluido, cubierto) => Object.entries({
    '': 'No, falta pagar', transferencia: 'Sí, por transferencia', efectivo: 'Sí, en efectivo',
    ...(metodo === 'otro' && { otro: 'Sí, por otro medio' }), ...(incluido && { incluido: 'Sí, junto con el pedido' }),
  }).map(([v, t]) => `<option value="${v}" ${v === (cubierto ? 'incluido' : metodo || '') ? 'selected' : ''}>${t}</option>`).join('');

  // metodo: cómo pagó, o null si la seña está acordada pero todavía no la pagó
  function agregarCobro({ id = '', sena = false, monto = '', metodo = null } = {}) {
    cobros.insertAdjacentHTML('beforeend', `
    <fieldset class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 border border-outline-variant rounded min-w-0" data-id="${id}" data-sena="${sena ? 1 : ''}">
      <label class="${etiqueta}">${sena ? 'Seña' : 'Pago'} $<input data-campo="monto" type="number" min="0.01" step="0.01" value="${monto}" class="${campo}"></label>
      <label class="${etiqueta}">¿Ya lo pagó?<select data-campo="metodo" class="${campo} pr-8">
        ${opcionesPago(metodo)}
      </select></label>
      ${sena ? '' : '<button type="button" data-quitar-cobro class="sm:col-span-2 justify-self-start py-1 text-sm text-error underline">Quitar pago</button>'}
    </fieldset>`);
  }

  function mostrarTotal() {
    const envioAPagar = de(envio, 'tipo').value === 'pagar';
    ['monto', 'metodo'].forEach(c => { de(envio, c).parentElement.hidden = !envioAPagar; });
    de(envio, 'monto').required = envioAPagar;
    const total = [...filas.children].reduce((s, f) => s + Number(de(f, 'precio').value) * Number(de(f, 'cantidad').value), 0)
      + (montoEnvio() || 0);
    const pagos   = filasCobro().map(f => ({ monto: Number(de(f, 'monto').value), pagado: Boolean(de(f, 'metodo').value) }));
    const cobrado = pagosMP().concat(pagos).reduce((s, c) => s + (c.pagado ? Number(c.monto) : 0), 0);
    const cargado = pagosMP().concat(pagos).reduce((s, c) => s + Number(c.monto), 0);
    const falta = Math.round((total - cobrado) * 100) / 100;
    document.getElementById('ventaTotal').textContent   = pesos(total);
    document.getElementById('ventaCobrado').textContent = pesos(cobrado);
    document.getElementById('ventaFalta').textContent   = falta < 0 ? `Cobraste ${pesos(-falta)} de más` : pesos(falta);
    sinCargar = Math.round((total - cargado) * 100) / 100;
    document.getElementById('ventaSaldo').classList.toggle('hidden', sinCargar <= 0);
    // Si se eligió cómo pagó, el monto no puede quedar vacío
    cobros.querySelectorAll('fieldset').forEach(f => { de(f, 'monto').required = Boolean(de(f, 'metodo').value); });
    filas.querySelectorAll('[data-quitar]').forEach(b => { b.hidden = filas.children.length === 1; });
  }

  // Un producto que ya estaba en el pedido se corrige escribiendo: puede no existir más en el catálogo
  function agregarFilaExistente(i) {
    filas.insertAdjacentHTML('beforeend', `
    <fieldset class="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 border border-outline-variant rounded min-w-0" data-id="${i.id}">
      <label class="${etiqueta} col-span-2 sm:col-span-4">Producto *<input data-campo="detalle" required maxlength="150" value="${escHtml(i.nombre_producto)}" class="${campo}"></label>
      <label class="${etiqueta}">Color<input data-campo="color" maxlength="50" value="${escHtml(i.color)}" class="${campo}"></label>
      <label class="${etiqueta}">Talle<input data-campo="talle" maxlength="10" value="${escHtml(i.talle)}" class="${campo}"></label>
      <label class="${etiqueta}">Cantidad *<input data-campo="cantidad" type="number" min="1" step="1" value="${i.cantidad}" required class="${campo}"></label>
      <label class="${etiqueta}">Precio c/u $ *<input data-campo="precio" type="number" min="0.01" step="0.01" value="${i.precio_unitario}" required class="${campo}"></label>
      <button type="button" data-quitar class="col-span-2 sm:col-span-4 justify-self-start py-1 text-sm text-error underline">Quitar producto</button>
    </fieldset>`);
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
    if (fila.dataset.id) return; // ya estaba en el pedido: no depende del catálogo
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

  [cobros, envio].forEach(c => c.addEventListener('input', mostrarTotal));
  cobros.addEventListener('click', e => {
    if (!e.target.closest('[data-quitar-cobro]')) return;
    e.target.closest('fieldset').remove();
    mostrarTotal();
  });
  document.getElementById('ventaSaldo').addEventListener('click', () => {
    agregarCobro({ monto: sinCargar });
    mostrarTotal();
    de(cobros.lastElementChild, 'metodo').focus();
  });

  // Deja la ventana lista para un pedido nuevo (null) o para editar uno
  function cargar(pedido) {
    editando = pedido;
    form.reset();
    error.textContent = '';
    filas.innerHTML = cobros.innerHTML = '';
    document.getElementById('ventaTitulo').textContent = pedido ? `Editar pedido #${pedido.id}` : 'Registrar pedido';
    document.getElementById('ventaPreparacion').classList.toggle('hidden', Boolean(pedido)); // se tilda desde el listado
    form.querySelector('[type="submit"]').textContent = pedido ? 'Guardar' : 'Registrar';
    if (pedido) {
      ['nombre_cliente', 'whatsapp', 'email', 'direccion'].forEach(c => { form.elements[c].value = pedido[c] || ''; });
      form.elements.notas.value = (pedido.notas || '').replace(/^Cargado a mano(: )?/, '');
      pedido.items.forEach(agregarFilaExistente);
      pagosMP().forEach(c => cobros.insertAdjacentHTML('beforeend', `<p class="text-sm text-on-surface-variant">Mercado Pago: ${pesos(c.monto)} cobrados</p>`));
    } else {
      agregarFila();
    }
    let manuales = (pedido?.cobros || []).filter(c => c.metodo !== 'mercadopago');
    const conCargo   = Number(pedido?.envio) > 0;
    const cobroEnvio = conCargo ? manuales.find(c => c.envio) : undefined;
    manuales = manuales.filter(c => c !== cobroEnvio);
    envio.dataset.id = cobroEnvio?.id || '';
    de(envio, 'tipo').value  = conCargo ? 'pagar' : pedido?.envio == null ? '' : 'bonificado';
    de(envio, 'monto').value = conCargo ? pedido.envio : '';
    de(envio, 'metodo').innerHTML = opcionesPago(cobroEnvio?.pagado ? cobroEnvio.metodo : null, conCargo && !cobroEnvio, conCargo && !cobroEnvio && cobradoDe(pedido) >= Number(pedido.total));
    if (!manuales.some(c => c.sena) && !manuales.some(c => c.pagado) && !pagosMP().length) agregarCobro({ sena: true });
    manuales.forEach(c => agregarCobro({ ...c, metodo: c.pagado ? c.metodo : null }));
    mostrarTotal();
  }

  // Al cerrar sin registrar no se borra lo cargado: al volver a abrir sigue ahí
  document.getElementById('ventaCancelar').addEventListener('click', () => dialogo.close());
  window.cerrarAlTocarFuera(dialogo, () => dialogo.close());

  async function abrir(desde, pedido = null, irACobros = false) {
    desde.disabled = true;
    try {
      if (!productos) {
        const resp = await fetch(`${window.API_URL}/api/v1/pedidos/productos`);
        if (!resp.ok) throw new Error();
        // Solo personalizados, con los sets al final; lo demás se describe en "Otro"
        const esSet = p => /^set\b/i.test(p.nombre);
        productos = (await resp.json()).productos.filter(esPersonalizado)
          .sort((a, b) => esSet(a) - esSet(b) || a.nombre.localeCompare(b.nombre, 'es'));
      }
      if (pedido || editando || !filas.children.length) cargar(pedido);
      dialogo.showModal();
      if (irACobros) cobros.scrollIntoView({ block: 'center' });
    } catch {
      productos = null;
      alert('No se pudieron cargar los productos. Probá de nuevo.');
    } finally {
      desde.disabled = false;
    }
  }
  boton.addEventListener('click', () => abrir(boton));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const datos = new FormData(form);
    const preparacion = datos.getAll('preparacion');
    datos.delete('preparacion');
    const datosCliente = Object.fromEntries([...datos].map(([k, v]) => [k, v.trim()]));
    error.textContent = '';
    btn.disabled = true;
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pagos/admin/venta${editando ? `/${editando.id}` : ''}`, {
        method:      editando ? 'PUT' : 'POST',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({
          datosCliente,
          preparacion,
          envio:  montoEnvio(),
          cobros: filasCobro().filter(f => de(f, 'monto').value).map(f => ({
            id:     Number(f.dataset.id) || null,
            sena:   Boolean(f.dataset.sena),
            envio:  f === envio,
            monto:  Number(de(f, 'monto').value),
            metodo: de(f, 'metodo').value || null,
          })),
          items: [...filas.children].map(f => ({
            id:              Number(f.dataset.id) || null,
            producto_id:     Number(de(f, 'producto')?.value) || null,
            detalle:         de(f, 'detalle').value.trim(),
            color:           de(f, 'color').value.trim() || null,
            talle:           de(f, 'talle').value.trim() || null,
            cantidad:        Number(de(f, 'cantidad').value),
            precio_unitario: Number(de(f, 'precio').value),
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'No se pudo guardar el pedido');
      cargar(null);
      dialogo.close();
      alGuardar();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  return abrir;
}
