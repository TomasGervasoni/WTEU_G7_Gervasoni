// =============================================================================
// Pedidos/PedidosPages/PedidosCatalogo.js
// JS de página — CU-011 Visualizar catálogo, CU-012 Agregar al carrito.
// Gestiona el localStorage del carrito (fuente de verdad del browser).
// =============================================================================

(function () {
  'use strict';

  // ── Helper de escape ──────────────────────────────────────────────────────
  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ── Carrito en localStorage ───────────────────────────────────────────────
  const CARRITO_KEY = 'wteu_carrito';

  function getCarrito() {
    try { return JSON.parse(localStorage.getItem(CARRITO_KEY)) || []; }
    catch { return []; }
  }

  function saveCarrito(items) {
    localStorage.setItem(CARRITO_KEY, JSON.stringify(items));
    window.actualizarBadgeCarrito();
  }

  function agregarAlCarrito(item) {
    const carrito = getCarrito();
    // Buscar si ya existe el mismo producto+color+talle
    const idx = carrito.findIndex(
      i => i.producto_id === item.producto_id && i.color === item.color && i.talle === item.talle
    );
    if (idx >= 0) {
      carrito[idx].cantidad += 1;
    } else {
      carrito.push({ ...item, cantidad: 1 });
    }
    saveCarrito(carrito);
  }

  // ── Referencias al DOM ────────────────────────────────────────────────────
  const grid       = document.querySelector('.grid.grid-cols-1.sm\\:grid-cols-2');
  const selectSort = document.getElementById('ordenProductos');
  const selTalle   = document.getElementById('filtroTalle');
  const selColor   = document.getElementById('filtroColor');
  const categorias = document.getElementById('filtroCategorias');
  const cantidad   = document.getElementById('cantidadProductos');

  let productos = [];
  let categoria = '';

  // ── CU-011 — Filtros armados con los valores que tienen los productos ─────
  const unicos = valores => [...new Set(valores.filter(Boolean))];
  const LETRAS = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
  // Primero los talles numéricos (niños), después las letras y al final el resto (Único)
  const pesoTalle = t => Number(t) || 100 + (LETRAS.indexOf(t) + 1 || 50);

  function armarFiltros() {
    const variantes = productos.flatMap(p => p.variantes);
    const opciones = valores => valores.map(v => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join('');
    selTalle.insertAdjacentHTML('beforeend', opciones(unicos(variantes.map(v => v.talle)).sort((a, b) => pesoTalle(a) - pesoTalle(b))));
    selColor.insertAdjacentHTML('beforeend', opciones(unicos(variantes.map(v => v.color)).sort((a, b) => a.localeCompare(b, 'es'))));

    categorias.innerHTML = ['', ...unicos(productos.map(p => p.categoria)).sort((a, b) => a.localeCompare(b, 'es'))]
      .map(c => `<button type="button" data-categoria="${escHtml(c)}" aria-pressed="${c === categoria}"
        class="text-left text-label-sm font-label-sm px-3 py-2 rounded-lg [overflow-wrap:anywhere] text-on-surface-variant hover:bg-surface-container-low aria-pressed:bg-surface-container-high aria-pressed:text-primary aria-pressed:font-bold">${escHtml(c) || 'Todos los productos'}</button>`).join('');
  }

  // Los productos a consultar se ordenan por el piso de su rango
  const precioOrden = p => Number(p.precio) || 29000;

  function mostrarProductos() {
    const talle = selTalle.value;
    const color = selColor.value;
    const orden = selectSort.value;
    const visibles = productos.filter(p =>
      (!categoria || p.categoria === categoria) &&
      // talle y color tienen que coincidir en la misma variante
      ((!talle && !color) || p.variantes.some(v => (!talle || v.talle === talle) && (!color || v.color === color)))
    );
    if (orden === 'price-asc')  visibles.sort((a, b) => precioOrden(a) - precioOrden(b));
    if (orden === 'price-desc') visibles.sort((a, b) => precioOrden(b) - precioOrden(a));

    cantidad.textContent = `${visibles.length} producto${visibles.length === 1 ? '' : 's'}`;
    grid.innerHTML = visibles.map(p => tarjetaProductoCatalogo(p, escHtml)).join('') ||
      `<div class="col-span-full text-center py-16 text-on-surface-variant font-label-sm">Sin productos disponibles</div>`;
  }

  // ── CU-011 — Cargar catálogo ──────────────────────────────────────────────
  async function cargarCatalogo() {
    if (!grid) return;

    grid.innerHTML = `<div class="col-span-full flex justify-center py-16">
      <span class="text-on-surface-variant font-label-sm animate-pulse">Cargando catálogo...</span>
    </div>`;

    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/productos`);
      const data = await resp.json();

      if (!resp.ok) throw new Error(data.mensaje || 'Error al cargar catálogo');

      productos = data.productos || [];
      armarFiltros();
      mostrarProductos();
    } catch (err) {
      console.error('[CU-011]', err);
      grid.innerHTML = `<div class="col-span-full text-center py-16 text-error font-label-sm">${err.message}</div>`;
    }
  }

  // ── CU-012 — Elegir color y talle sin salir del catálogo ──────────────────
  const dialogo  = document.getElementById('dialogoVariante');
  const elColor  = document.getElementById('varianteColor');
  const elTalle  = document.getElementById('varianteTalle');
  let elegido    = null;

  const llenar = (select, valores) => {
    select.innerHTML = (valores.length > 1 ? '<option value="">Elegí una opción</option>' : '') +
      valores.map(v => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join('');
    select.required = valores.length > 0;
    select.parentElement.hidden = valores.length === 0;
  };
  // Muestra la principal al instante y suma las demás cuando llegan
  const foto       = document.getElementById('varianteFoto');
  const miniaturas = document.getElementById('varianteMiniaturas');
  async function mostrarFotos(producto) {
    foto.src = producto.imagen_principal || 'https://placehold.co/400x400/eceef0/45464c?text=Sin+imagen';
    foto.alt = producto.nombre;
    miniaturas.innerHTML = '';
    const resp = await fetch(`${window.API_URL}/api/v1/pedidos/productos/${producto.id}`).catch(() => null);
    if (!resp?.ok) return;
    const { imagenes } = (await resp.json()).producto;
    if (elegido !== producto || imagenes.length < 2) return;
    miniaturas.innerHTML = imagenes.map((img, i) => `
      <button type="button" class="shrink-0 w-14 h-14 rounded overflow-hidden border border-outline-variant" aria-label="Ver foto ${i + 1}">
        <img src="${escHtml(img.url)}" alt="" class="w-full h-full object-cover">
      </button>`).join('');
  }
  miniaturas.addEventListener('click', e => {
    const img = e.target.closest('button')?.querySelector('img');
    if (img) foto.src = img.src;
  });

  const talles = color => unicos(elegido.variantes.filter(v => !color || v.color === color).map(v => v.talle))
    .sort((a, b) => pesoTalle(a) - pesoTalle(b));

  grid.addEventListener('click', e => {
    const btn = e.target.closest('.btn-agregar-carrito');
    if (!btn) return;
    elegido = productos.find(p => String(p.id) === btn.dataset.id);
    document.getElementById('varianteNombre').textContent = elegido.nombre;
    llenar(elColor, unicos(elegido.variantes.map(v => v.color)));
    llenar(elTalle, talles(elColor.value));
    mostrarFotos(elegido);
    dialogo.showModal();
  });

  // Solo se ofrecen los talles que existen en el color elegido
  elColor.addEventListener('change', () => llenar(elTalle, talles(elColor.value)));

  // El formulario ocupa todo el popup: un click en el dialog mismo es un click afuera
  dialogo.addEventListener('click', e => { if (e.target === dialogo) dialogo.close(); });

  dialogo.addEventListener('close', () => {
    if (dialogo.returnValue !== 'agregar') return;
    dialogo.returnValue = '';
    agregarAlCarrito({
      producto_id:     elegido.id,
      nombre_producto: elegido.nombre,
      imagen_url:      elegido.imagen_principal,
      precio_unitario: Number(elegido.precio),
      color:           elColor.value || null,
      talle:           elTalle.value || null,
    });
    const btn = grid.querySelector(`.btn-agregar-carrito[data-id="${elegido.id}"]`);
    const original = btn.innerHTML;
    btn.textContent = '✓ Agregado';
    setTimeout(() => { btn.innerHTML = original; }, 1200);
  });

  // Ordenar y filtrar sin recargar la API
  [selectSort, selTalle, selColor].forEach(s => s.addEventListener('change', mostrarProductos));
  categorias.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    categoria = btn.dataset.categoria;
    categorias.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === btn));
    mostrarProductos();
  });

  // ── Actualizar links de navbar ─────────────────────────────────────────────
  const carritoLink = document.querySelector('a[href="#"]');
  document.querySelectorAll('nav a, header a').forEach(a => {
    const icon = a.querySelector('.material-symbols-outlined');
    if (icon?.textContent.trim() === 'shopping_bag') {
      a.href = '/Pedidos/PedidosPages/PedidosCarrito.html';
    }
    if (icon?.textContent.trim() === 'person') {
      a.href = '/Seguridad/SeguridadPages/SeguridadLogin.html';
    }
  });

  // ── pullFromServer al cargar (si el usuario está autenticado) ─────────────
  // Nota: pullFromServer significa traer el carrito guardado en el servidor
  // y UNIRLO (merge) con el local — no sobreescribirlo.
  // El carrito local tiene prioridad sobre el del servidor.
  async function pullFromServer() {
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/carrito`, {
        credentials: 'include',
      });
      if (!resp.ok) return; // 401 = no autenticado, ignorar silenciosamente
      const data = await resp.json();
      const serverItems = data.items || [];
      if (serverItems.length === 0) return;

      const carritoLocal = getCarrito();
      // Solo agregar items del servidor que no estén en local
      serverItems.forEach(serverItem => {
        const existe = carritoLocal.find(
          i => i.producto_id === serverItem.producto_id &&
               i.color === serverItem.color && i.talle === serverItem.talle
        );
        if (!existe) {
          carritoLocal.push({
            producto_id:     serverItem.producto_id,
            nombre_producto: serverItem.nombre_producto,
            imagen_url:      serverItem.imagen_url,
            precio_unitario: serverItem.precio_unitario,
            color:           serverItem.color,
            talle:           serverItem.talle,
            cantidad:        serverItem.cantidad,
          });
        }
      });
      saveCarrito(carritoLocal);
    } catch { /* silencio — sin conexión o no autenticado */ }
  }

  // ── Carga inicial ─────────────────────────────────────────────────────────
  pullFromServer();
  cargarCatalogo();
})();
