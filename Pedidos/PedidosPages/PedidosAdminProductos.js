// =============================================================================
// Pedidos/PedidosPages/PedidosAdminProductos.js
// JS de página — CU-019 (admin) gestión de productos y búsqueda.
// Reemplaza el script inline de micro-interacciones de Stitch.
// =============================================================================

(function () {
  'use strict';

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ── Referencias al DOM ────────────────────────────────────────────────────
  const listaProductos = document.querySelector('.space-y-6');
  const inputBusqueda  = document.querySelector('input[type="text"]');
  const btnNuevo       = [...document.querySelectorAll('button')].find(b =>
    b.textContent.trim().toUpperCase().includes('NUEVO PRODUCTO'));

  // ── Modal de crear/editar producto ────────────────────────────────────────
  const modalHTML = `
  <div id="modalProducto" class="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm" style="display:none!important">
    <div class="bg-surface-container-lowest border border-outline-variant shadow-xl w-full max-w-lg mx-4 rounded-lg max-h-[90dvh] overflow-y-auto">
      <div class="flex justify-between items-center px-4 py-2 sm:px-6 sm:py-4 border-b border-outline-variant bg-surface-bright">
        <h2 id="modalProductoTitulo" class="font-headline-md text-lg font-semibold sm:text-headline-md text-primary">Nuevo producto</h2>
        <button id="btnCerrarModalProducto" class="p-2 hover:bg-surface-variant rounded-full">
          <span translate="no" class="material-symbols-outlined">close</span>
        </button>
      </div>
      <form id="formProducto" class="p-4 space-y-3 sm:p-6 sm:space-y-4 overflow-y-auto max-h-[calc(90dvh-4rem)] sm:max-h-[70vh]">
        <input type="hidden" id="prodId">
        <div>
          <label class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase mb-1">Nombre *</label>
          <input id="prodNombre" type="text" required class="w-full border border-outline-variant px-2 py-1 sm:px-3 sm:py-2 font-body-md focus:border-primary outline-none transition-colors rounded-sm bg-surface-container-lowest">
        </div>
        <div>
          <label class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase mb-1">Descripción</label>
          <textarea id="prodDescripcion" rows="3" class="w-full border border-outline-variant px-2 py-1 sm:px-3 sm:py-2 font-body-md focus:border-primary outline-none transition-colors rounded-sm bg-surface-container-lowest resize-none"></textarea>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase mb-1">Categoría</label>
            <input id="prodCategoria" type="text" class="w-full border border-outline-variant px-2 py-1 sm:px-3 sm:py-2 font-body-md focus:border-primary outline-none transition-colors rounded-sm bg-surface-container-lowest">
          </div>
          <div>
            <label class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase mb-1">Tipo de tela</label>
            <input id="prodTela" type="text" class="w-full border border-outline-variant px-2 py-1 sm:px-3 sm:py-2 font-body-md focus:border-primary outline-none transition-colors rounded-sm bg-surface-container-lowest">
          </div>
        </div>
        <div>
          <label class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase mb-1">Precio *</label>
          <input id="prodPrecio" type="text" maxlength="60" required placeholder="29000, Consultar o $29.000 a $60.000" class="w-full border border-outline-variant px-2 py-1 sm:px-3 sm:py-2 font-body-md focus:border-primary outline-none transition-colors rounded-sm bg-surface-container-lowest">
        </div>
        <div class="grid grid-cols-2 gap-x-4 gap-y-1">
          <div>
            <label for="prodColores" class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase mb-1">Colores</label>
            <input id="prodColores" type="text" placeholder="negro, blanco" class="w-full border border-outline-variant px-2 py-1 sm:px-3 sm:py-2 font-body-md focus:border-primary outline-none transition-colors rounded-sm bg-surface-container-lowest">
          </div>
          <div>
            <label for="prodTalles" class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase mb-1">Talles</label>
            <input id="prodTalles" type="text" placeholder="S, M, L, XL" class="w-full border border-outline-variant px-2 py-1 sm:px-3 sm:py-2 font-body-md focus:border-primary outline-none transition-colors rounded-sm bg-surface-container-lowest">
          </div>
          <p class="col-span-2 text-[11px] sm:text-xs text-on-surface-variant">Separalos con comas. El cliente va a poder elegir cada color en todos los talles.</p>
        </div>
        <!-- Editor multimedia estilo Shopify -->
        <div id="modalImagenesZona" class="border-t border-outline-variant pt-4 mt-4 rounded-md">
          <div class="flex justify-between items-center mb-2">
            <label class="block font-label-sm text-[10px] sm:text-label-sm text-on-surface-variant uppercase font-bold">Imágenes / Multimedia</label>
            <span id="modalImagenEstado" class="text-xs text-secondary font-medium"></span>
          </div>
          <div id="modalImagenesGrid" class="grid grid-cols-4 gap-3"></div>
          <p class="mt-2 text-[11px] sm:text-xs text-on-surface-variant">Arrastrá fotos desde una carpeta hasta acá. Mové las miniaturas para ordenarlas: la primera es la principal.</p>
          <input type="file" id="inputModalSubirImagen" accept="image/jpeg,image/png,image/webp" multiple class="hidden">
        </div>
        <div id="prodErrorModal" class="p-3 bg-error-container text-on-error-container text-sm rounded-sm" style="display:none"></div>
        <div class="flex gap-3 pt-2">
          <button type="submit" class="flex-1 bg-primary text-on-primary font-label-sm text-label-sm py-3 uppercase tracking-wider hover:opacity-90 transition-opacity rounded-sm">Guardar</button>
          <button type="button" id="btnCancelarModalProducto" class="flex-1 border border-outline-variant font-label-sm text-label-sm py-3 uppercase tracking-wider hover:bg-surface-variant rounded-sm">Cancelar</button>
        </div>
      </form>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', modalHTML);

  const modalProducto = document.getElementById('modalProducto');

  function abrirModal()  { modalProducto.style.cssText = ''; }
  function cerrarModal() { modalProducto.style.cssText = 'display:none!important'; }
  window.cerrarAlTocarFuera(modalProducto, cerrarModal);

  document.getElementById('btnCerrarModalProducto')?.addEventListener('click', cerrarModal);
  document.getElementById('btnCancelarModalProducto')?.addEventListener('click', cerrarModal);

  // ── Colores y talles, escritos con comas ──────────────────────────────────
  const inputColores = document.getElementById('prodColores');
  const inputTalles  = document.getElementById('prodTalles');
  const separar      = texto => texto.split(',').map(t => t.trim()).filter(Boolean);
  const variantesEscritas = () => JSON.stringify([separar(inputColores.value), separar(inputTalles.value)]);
  let variantesAlAbrir;

  function mostrarVariantes(variantes) {
    const unicos = campo => [...new Set(variantes.map(v => v[campo]).filter(Boolean))].join(', ');
    inputColores.value = unicos('color');
    inputTalles.value  = unicos('talle');
    variantesAlAbrir   = variantesEscritas();
  }

  // Un número es el precio; cualquier otra cosa ("Consultar", "$29.000 a $60.000") se muestra tal cual
  function leerPrecio(escrito) {
    const texto = escrito.trim();
    const n = texto.replace(/[$\s]/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(n)) return { precio: Number(n.replace(/\./g, '').replace(',', '.')) }; // 29.000,50
    if (/^\d+([.,]\d{1,2})?$/.test(n)) return { precio: Number(n.replace(',', '.')) };
    return { precio: 0, precio_texto: texto };
  }

  function setModalEditar(prod) {
    document.getElementById('modalProductoTitulo').textContent = 'Editar producto';
    document.getElementById('prodId').value          = prod.id;
    document.getElementById('prodNombre').value      = prod.nombre || '';
    document.getElementById('prodDescripcion').value = prod.descripcion || '';
    document.getElementById('prodCategoria').value   = prod.categoria || '';
    document.getElementById('prodTela').value        = prod.tela || '';
    document.getElementById('prodPrecio').value      = prod.precio || '';
    mostrarVariantes(prod.variantes);
    document.getElementById('prodErrorModal').style.display = 'none';
    cargarImagenesModal(prod.id);
    abrirModal();
  }

  function setModalNuevo() {
    document.getElementById('modalProductoTitulo').textContent = 'Nuevo producto';
    document.getElementById('formProducto').reset();
    mostrarVariantes([]);
    document.getElementById('prodId').value = '';
    document.getElementById('prodErrorModal').style.display = 'none';
    cargarImagenesModal(null);
    abrirModal();
  }

  // ── Editor multimedia estilo Shopify dentro del modal ─────────────────────
  async function cargarImagenesModal(prodId) {
    const grid   = document.getElementById('modalImagenesGrid');
    const estado = document.getElementById('modalImagenEstado');
    if (!grid) return;

    if (!prodId) {
      if (estado) estado.textContent = '';
      grid.innerHTML = `
        <div class="col-span-4 py-6 border-2 border-dashed border-outline-variant rounded-md flex flex-col items-center justify-center text-on-surface-variant/70 bg-surface-container/30">
          <span translate="no" class="material-symbols-outlined text-[28px] mb-1 opacity-60">image</span>
          <p class="text-xs font-medium">Guarda el producto para habilitar el editor de imágenes</p>
        </div>`;
      return;
    }

    if (estado) {
      estado.textContent = 'Cargando multimedia...';
      estado.className = 'text-xs text-secondary font-medium animate-pulse';
    }
    grid.innerHTML = '<div class="col-span-4 py-4 text-center text-on-surface-variant text-xs">Cargando imágenes...</div>';

    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/productos/${prodId}`, { credentials: 'include' });
      if (!resp.ok) throw new Error('No se pudieron cargar las imágenes');
      const data = await resp.json();
      const imagenes = Array.isArray(data.producto?.imagenes) ? data.producto.imagenes : [];

      if (estado) {
        estado.textContent = `${imagenes.length} ${imagenes.length === 1 ? 'imagen' : 'imágenes'}`;
        estado.className = 'text-xs text-secondary font-medium';
      }

      const htmlMiniaturas = imagenes.map((img, idx) => {
        const esPrincipal = idx === 0;
        const imgUrl = img.url || 'https://placehold.co/120x120/eceef0/45464c?text=Sin+imagen';
        return `
          <div class="miniatura aspect-square relative group rounded-md overflow-hidden border border-outline-variant bg-surface-container-lowest shadow-sm cursor-move" draggable="true" tabindex="0" data-id="${img.id}" aria-label="Foto ${idx + 1} de ${imagenes.length}. Flechas izquierda y derecha para moverla">
            <img src="${escHtml(imgUrl)}" alt="" draggable="false" class="w-full h-full object-cover">
            ${esPrincipal ? '<span class="absolute top-1.5 left-1.5 bg-primary text-on-primary text-[9px] font-bold px-1.5 py-0.5 rounded shadow">PRINCIPAL</span>' : ''}
            <div class="group-hover:opacity-100 group-focus-within:opacity-100 opacity-0 transition-opacity absolute inset-0 bg-black/50 flex items-center justify-center gap-2">
              <button type="button" class="btn-eliminar-modal-imagen bg-error text-on-error p-1.5 rounded-full hover:scale-110 transition-transform shadow-md flex items-center justify-center" data-img-id="${img.id || ''}" data-prod-id="${prodId}" title="Eliminar imagen">
                <span translate="no" class="material-symbols-outlined text-[16px]">delete</span>
              </button>
            </div>
          </div>
        `;
      }).join('');

      const htmlBotonAgregar = `
        <div id="btnModalAgregarImagen" class="aspect-square flex flex-col items-center justify-center border-2 border-dashed border-outline-variant hover:border-primary hover:bg-surface-variant/30 rounded-md cursor-pointer transition-all text-on-surface-variant hover:text-primary" title="Subir nueva imagen">
          <span translate="no" class="material-symbols-outlined text-[24px] mb-0.5">add_photo_alternate</span>
          <span class="text-[10px] font-semibold text-center leading-tight">Agregar o soltar fotos</span>
        </div>
      `;

      grid.innerHTML = htmlMiniaturas + htmlBotonAgregar;

      // Listeners: eliminar imagen
      grid.querySelectorAll('.btn-eliminar-modal-imagen').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const imgId = btn.dataset.imgId;
          const prId  = btn.dataset.prodId;
          if (!imgId || imgId === 'undefined') {
            alert('Esta imagen no tiene ID y no puede eliminarse individualmente.');
            return;
          }
          if (!confirm('¿Eliminar esta imagen del producto?')) return;

          try {
            const resDel = await fetch(`${window.API_URL}/api/v1/pedidos/admin/productos/${prId}/imagenes/${imgId}`, {
              method: 'DELETE',
              credentials: 'include'
            });
            const dataDel = await resDel.json();
            if (!resDel.ok) throw new Error(dataDel.mensaje || 'Error al eliminar');

            await cargarImagenesModal(prId);
            await cargarProductos(inputBusqueda?.value || '');
          } catch (err) {
            alert('Error: ' + err.message);
          }
        });
      });

      document.getElementById('btnModalAgregarImagen').addEventListener('click', () => inputImagen.click());

    } catch (err) {
      console.error('[Editor imágenes modal]', err);
      if (estado) {
        estado.textContent = 'Error al cargar';
        estado.className = 'text-xs text-error font-medium';
      }
      grid.innerHTML = '<div class="col-span-4 py-4 text-center text-error text-xs">' + escHtml(err.message) + '</div>';
    }
  }

  // ── Subir fotos: con el selector o arrastrándolas desde una carpeta ───────
  const zonaImagenes = document.getElementById('modalImagenesZona');
  const gridImagenes = document.getElementById('modalImagenesGrid');
  const inputImagen  = document.getElementById('inputModalSubirImagen');
  const prodIdActual = () => document.getElementById('prodId').value;

  async function subirImagenes(files) {
    const prodId = prodIdActual();
    if (!prodId || files.length === 0) return;
    const estado  = document.getElementById('modalImagenEstado');
    const errores = [];

    // De a una, para que queden en el orden en que se soltaron
    for (const [i, file] of files.entries()) {
      estado.textContent = `Subiendo ${i + 1} de ${files.length}...`;
      try {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('tiene que ser JPG, PNG o WebP');
        if (file.size > 4 * 1024 * 1024) throw new Error('supera los 4 MB');
        const formData = new FormData();
        formData.append('imagen', file);
        const resp = await fetch(`${window.API_URL}/api/v1/pedidos/admin/productos/${prodId}/imagenes`, {
          method: 'POST', credentials: 'include', body: formData,
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.mensaje || 'no se pudo subir');
      } catch (err) {
        errores.push(`${file.name}: ${err.message}`);
      }
    }
    if (prodIdActual() === prodId) await cargarImagenesModal(prodId);
    await cargarProductos(inputBusqueda?.value || '');
    if (errores.length) alert('No se subieron:\n' + errores.join('\n'));
  }

  inputImagen.addEventListener('change', () => {
    const files = [...inputImagen.files];
    inputImagen.value = '';
    subirImagenes(files);
  });

  // ── Ordenar fotos con el mouse (o con las flechas del teclado) ────────────
  let arrastrada = null;

  async function guardarOrden() {
    const prodId = prodIdActual();
    const ids = [...gridImagenes.querySelectorAll('.miniatura')].map(m => Number(m.dataset.id));
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/admin/productos/${prodId}/imagenes/orden`, {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'Error al guardar');
    } catch (err) {
      alert('No se guardó el orden: ' + err.message);
    }
    if (prodIdActual() === prodId) await cargarImagenesModal(prodId);
    await cargarProductos(inputBusqueda?.value || '');
  }

  // Pone `mini` en el lugar que ocupa `destino`
  function moverMiniatura(mini, destino) {
    const minis = [...gridImagenes.querySelectorAll('.miniatura')];
    destino[minis.indexOf(mini) < minis.indexOf(destino) ? 'after' : 'before'](mini);
  }

  gridImagenes.addEventListener('dragstart', e => {
    arrastrada = e.target.closest('.miniatura');
    if (!arrastrada) return;
    e.dataTransfer.effectAllowed = 'move';
    arrastrada.dataset.orden = [...gridImagenes.children].indexOf(arrastrada);
    arrastrada.classList.add('opacity-40');
  });
  gridImagenes.addEventListener('dragenter', e => {
    const destino = e.target.closest('.miniatura');
    if (arrastrada && destino && destino !== arrastrada) moverMiniatura(arrastrada, destino);
  });
  gridImagenes.addEventListener('dragend', () => {
    if (!arrastrada) return;
    const mini = arrastrada;
    arrastrada = null;
    mini.classList.remove('opacity-40');
    if ([...gridImagenes.children].indexOf(mini) !== Number(mini.dataset.orden)) guardarOrden();
  });
  gridImagenes.addEventListener('keydown', async e => {
    if (!e.target.matches('.miniatura') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const destino = e.key === 'ArrowLeft' ? e.target.previousElementSibling : e.target.nextElementSibling;
    if (!destino?.matches('.miniatura')) return;
    const { id } = e.target.dataset;
    moverMiniatura(e.target, destino);
    await guardarOrden();
    gridImagenes.querySelector(`.miniatura[data-id="${id}"]`)?.focus();
  });

  // En todo el modal se evita que el navegador abra el archivo si se suelta fuera de la zona
  const marcarZona = activa => zonaImagenes.classList.toggle('bg-secondary-fixed/30', activa);
  modalProducto.addEventListener('dragover', e => {
    e.preventDefault();
    marcarZona(!arrastrada && Boolean(prodIdActual()) && zonaImagenes.contains(e.target));
  });
  modalProducto.addEventListener('dragleave', e => { if (!modalProducto.contains(e.relatedTarget)) marcarZona(false); });
  modalProducto.addEventListener('drop', e => {
    e.preventDefault();
    marcarZona(false);
    if (!arrastrada && zonaImagenes.contains(e.target)) subirImagenes([...e.dataTransfer.files]);
  });

  // ── Submit del form (crear o editar) ──────────────────────────────────────
  document.getElementById('formProducto')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errDiv = document.getElementById('prodErrorModal');
    const id     = document.getElementById('prodId').value;
    const body   = {
      nombre:      document.getElementById('prodNombre').value.trim(),
      descripcion: document.getElementById('prodDescripcion').value.trim() || null,
      categoria:   document.getElementById('prodCategoria').value.trim() || null,
      tipo_tela:   document.getElementById('prodTela').value.trim() || null,
      ...leerPrecio(document.getElementById('prodPrecio').value),
    };
    // Solo si las tocó, para no rearmar las que ya estaban
    if (variantesEscritas() !== variantesAlAbrir) {
      body.colores = separar(inputColores.value);
      body.talles  = separar(inputTalles.value);
    }
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const url    = id
        ? `${window.API_URL}/api/v1/pedidos/admin/productos/${id}`
        : `${window.API_URL}/api/v1/pedidos/admin/productos`;
      const method = id ? 'PUT' : 'POST';

      const resp = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      });
      const data = await resp.json();
      if (!resp.ok) {
        errDiv.textContent = data.mensaje || 'Error al guardar';
        errDiv.style.display = 'block';
        return;
      }
      cerrarModal();
      await cargarProductos(inputBusqueda?.value || '');
    } catch {
      errDiv.textContent = 'Error de conexión';
      errDiv.style.display = 'block';
    } finally {
      submitBtn.disabled = false;
    }
  });

  // ── CU-019 (admin) — Cargar y renderizar productos ──────────────────────────
  async function cargarProductos(busqueda = '') {
    if (!listaProductos) return;
    const carga = cargarProductos.ultima = {}; // si se siguió escribiendo, esta respuesta se descarta
    listaProductos.innerHTML = `<p class="py-16 text-center text-on-surface-variant font-label-sm animate-pulse">Cargando productos...</p>`;

    try {
      const url = `${window.API_URL}/api/v1/pedidos/admin/productos${busqueda ? `?busqueda=${encodeURIComponent(busqueda)}` : ''}`;
      const resp = await fetch(url, { credentials: 'include' });

      if (resp.status === 401 || resp.status === 403) {
        window.location.href = '/Seguridad/SeguridadPages/SeguridadLogin.html';
        return;
      }

      const data = await resp.json();
      if (cargarProductos.ultima !== carga) return;
      if (!resp.ok) throw new Error(data.mensaje || 'Error al cargar productos');
      const productos = data.productos || [];

      if (productos.length === 0) {
        listaProductos.innerHTML = `<p class="text-center py-16 text-on-surface-variant font-label-sm">Sin productos</p>`;
        return;
      }

      listaProductos.innerHTML = productos.map(p => tarjetaProductoAdmin(p, escHtml)).join('');

      // Listeners: editar
      listaProductos.querySelectorAll('.btn-editar-producto').forEach(btn => {
        btn.addEventListener('click', () => setModalEditar({
          id:          btn.dataset.id,
          nombre:      btn.dataset.nombre,
          precio:      btn.dataset.precio,
          descripcion: btn.dataset.descripcion,
          categoria:   btn.dataset.categoria,
          tela:        btn.dataset.tela,
          variantes:   productos.find(p => p.id === Number(btn.dataset.id)).variantes,
        }));
      });

      // Listeners: activar/desactivar producto
      listaProductos.querySelectorAll('.btn-toggle-activo').forEach(btn => {
        btn.addEventListener('click', () => toggleActivo(
          parseInt(btn.dataset.id, 10),
          btn.dataset.activo === 'true'
        ));
      });

    } catch (err) {
      console.error('[PedidosAdminProductos]', err);
      listaProductos.innerHTML = `<p class="text-center py-16 text-error font-label-sm">${err.message}</p>`;
    }
  }

  // ── Toggle activo/inactivo ─────────────────────────────────────────────────
  async function toggleActivo(id, estaActivo) {
    const accion = estaActivo ? 'desactivar' : 'activar';
    if (!confirm(`¿${accion.charAt(0).toUpperCase() + accion.slice(1)} este producto?`)) return;
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/admin/productos/${id}`, {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activo: !estaActivo }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'Error');
      await cargarProductos(inputBusqueda?.value || '');
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  }

  // ── Botón Nuevo producto ───────────────────────────────────────────────────
  btnNuevo?.addEventListener('click', setModalNuevo);

  // ── Búsqueda con debounce ─────────────────────────────────────────────────
  let debounceTimer = null;
  inputBusqueda?.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => cargarProductos(inputBusqueda.value), 350);
  });

  // ── Sidebar hrefs ─────────────────────────────────────────────────────────
  document.querySelectorAll('aside a, nav a').forEach(a => {
    const texto = a.textContent.trim();
    if (texto === 'Resumen')  a.href = '/Dashboard/DashboardPages/DashboardAdmin.html';
    if (texto === 'Pedidos')  a.href = '/Pedidos/PedidosPages/PedidosAdminListado.html';
    if (texto === 'Clientes') a.href = '/Clientes/ClientesPages/ClientesAdminListado.html';
    if (texto === 'Salir') {
      a.href = '#';
      a.addEventListener('click', async (e) => {
        e.preventDefault();
        await fetch(`${window.API_URL}/api/v1/seguridad/logout`, { credentials: 'include' });
        window.location.href = '/Seguridad/SeguridadPages/SeguridadLogin.html';
      });
    }
  });

  // ── Carga inicial ─────────────────────────────────────────────────────────
  cargarProductos();
})();
