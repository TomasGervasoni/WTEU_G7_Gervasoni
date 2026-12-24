// =============================================================================
// Pedidos/PedidosPages/PedidosDetalleProducto.js
// JS de página — CU-009 (detalle) + CU-010 (agregar al carrito con talle/color).
// Lee el ID del producto del query string: ?id=123
// =============================================================================

(function () {
  'use strict';

  const CARRITO_KEY = 'wteu_carrito';

  function escHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getCarrito() {
    try { return JSON.parse(localStorage.getItem(CARRITO_KEY)) || []; }
    catch { return []; }
  }

  function saveCarrito(items) {
    localStorage.setItem(CARRITO_KEY, JSON.stringify(items));
    window.actualizarBadgeCarrito();
    window.guardarCarritoEnCuenta();
  }

  // ── Leer query string ─────────────────────────────────────────────────────
  const params     = new URLSearchParams(window.location.search);
  const productoId = parseInt(params.get('id'), 10);

  if (!productoId) {
    window.location.href = '/Pedidos/PedidosPages/PedidosCatalogo.html';
    return;
  }

  // Referencias seguras por ID
  const galeria            = document.getElementById('galeria');
  const contenedorNombre   = document.getElementById('productoNombre');
  const contenedorPrecio   = document.getElementById('productoPrecio');
  const contenedorDesc     = document.getElementById('productoDescripcion');
  const colorContainer     = document.getElementById('colorContainer');
  const talleContainer     = document.getElementById('talleContainer');
  const colorSelTexto      = document.getElementById('colorSeleccionadoTexto');
  const btnAgregar         = document.getElementById('btnAgregarCarrito');
  const thumbnailsWrap   = document.querySelector('.flex.md\\:flex-col.gap-base');

  // Estado local de selección
  let producto     = null;
  let colorSel     = null;
  let talleSel     = null;
  let imagenActual = null;

  // ── Cargar producto ───────────────────────────────────────────────────────
  async function cargarProducto() {
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/pedidos/productos/${productoId}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.mensaje || 'Producto no encontrado');
      producto = data.producto;
      renderizarProducto(producto);
    } catch (err) {
      console.error('[PedidosDetalleProducto]', err);
      document.querySelector('main')?.insertAdjacentHTML('afterbegin',
        `<p class="p-4 text-error font-label-sm">${err.message}</p>`);
    }
  }

  function renderizarProducto(p) {
    // Título, precio y descripción
    if (contenedorNombre) contenedorNombre.textContent = p.nombre;
    if (contenedorPrecio) contenedorPrecio.textContent = textoPrecio(p);
    if (contenedorDesc) contenedorDesc.textContent = p.descripcion || 'Sin descripción disponible.';
    document.title = `${p.nombre} — TOWN ESTILO URBANO`;

    // Imágenes
    const imagenes = Array.isArray(p.imagenes) ? p.imagenes : [];
    const urls = imagenes.length ? imagenes.map(i => i.url) : ['https://placehold.co/600x750/eceef0/45464c?text=Sin+imagen'];
    const inicial = Math.max(0, imagenes.findIndex(i => i.es_principal));

    // Se ven enteras, sin recortar el diseño; el deslizado es el del navegador
    galeria.innerHTML = urls.map((url, idx) => `
      <img src="${escHtml(url)}" alt="${escHtml(p.nombre)}${urls.length > 1 ? `, foto ${idx + 1} de ${urls.length}` : ''}"
        class="w-full h-full shrink-0 snap-center snap-always object-contain" ${idx === inicial ? '' : 'loading="lazy"'}>`).join('');

    // Actualizar thumbnails (reemplazar los hardcodeados de Stitch)
    if (thumbnailsWrap && imagenes.length > 0) {
      thumbnailsWrap.innerHTML = imagenes.map((img, idx) => `
        <button class="thumb-btn flex-shrink-0 w-16 h-16 rounded border-2 border-outline-variant overflow-hidden transition-all">
          <img src="${escHtml(img.url)}" class="w-full h-full object-cover" alt="Vista ${idx + 1}" loading="lazy">
        </button>`).join('');

      thumbnailsWrap.querySelectorAll('.thumb-btn').forEach((btn, idx) => {
        btn.addEventListener('click', () => galeria.scrollTo({ left: idx * galeria.clientWidth, behavior: 'smooth' }));
      });
    }

    // La foto a la vista es la que se marca abajo y la que va al carrito
    const marcarFoto = idx => {
      imagenActual = urls[idx];
      thumbnailsWrap?.querySelectorAll('.thumb-btn').forEach((b, i) => {
        b.classList.toggle('border-primary', i === idx);
        b.classList.toggle('border-outline-variant', i !== idx);
      });
    };
    galeria.scrollLeft = inicial * galeria.clientWidth;
    marcarFoto(inicial);
    galeria.addEventListener('scroll', () => marcarFoto(Math.round(galeria.scrollLeft / galeria.clientWidth)));

    // Colores y talles dinámicos desde variantes
    const variantes = Array.isArray(p.variantes) ? p.variantes : [];
    const coloresUnicos = [...new Set(variantes.map(v => v.color).filter(Boolean))];
    const tallesUnicos  = [...new Set(variantes.map(v => v.talle).filter(Boolean))];

    if (variantes.length === 0) {
      if (colorContainer) colorContainer.innerHTML = '<span class="text-label-sm text-on-surface-variant">Único color</span>';
      if (talleContainer) talleContainer.innerHTML = '<span class="text-label-sm text-on-surface-variant">Talle único</span>';
    } else {
      // Reemplazar botones de color
      if (colorContainer) {
        colorContainer.innerHTML = coloresUnicos.map(c => `
          <button aria-label="${escHtml(c)}"
            class="color-btn w-10 h-10 rounded-full border border-outline-variant ring-2 ring-offset-2 ring-transparent
                   hover:border-primary transition-all shadow-sm font-label-sm"
            data-color="${escHtml(c)}"
            title="${escHtml(c)}"
            style="background: ${colorToCSS(c)}">
          </button>`).join('');

        colorContainer.querySelectorAll('.color-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            colorContainer.querySelectorAll('.color-btn').forEach(b => {
              b.classList.remove('ring-primary', 'border-primary');
              b.classList.add('border-outline-variant');
            });
            btn.classList.add('ring-primary', 'border-primary');
            btn.classList.remove('border-outline-variant');
            colorSel = btn.dataset.color;
            if (colorSelTexto) colorSelTexto.textContent = colorSel;
          });
        });
      }

      // Reemplazar botones de talle
      if (talleContainer) {
        talleContainer.innerHTML = tallesUnicos.map(t => {
          return `<button class="talle-btn w-14 h-12 rounded-sm border font-label-sm text-label-sm uppercase transition-colors shadow-sm
            border-outline-variant bg-surface text-primary hover:border-primary"
            data-talle="${escHtml(t)}">${escHtml(t)}</button>`;
        }).join('');

        talleContainer.querySelectorAll('.talle-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            talleContainer.querySelectorAll('.talle-btn').forEach(b => {
              b.classList.remove('bg-primary', 'text-on-primary', 'border-primary');
              b.classList.add('bg-surface', 'text-primary', 'border-outline-variant');
            });
            btn.classList.remove('bg-surface', 'text-primary', 'border-outline-variant');
            btn.classList.add('bg-primary', 'text-on-primary', 'border-primary');
            talleSel = btn.dataset.talle;
          });
        });
      }
    }

    // Con una sola opción no hay nada que elegir: queda seleccionada
    [colorContainer, talleContainer].forEach(contenedor => {
      const opciones = contenedor?.querySelectorAll('button') || [];
      if (opciones.length === 1) opciones[0].click();
    });

    // Botón "Agregar al carrito" (o WhatsApp si se cotiza o se personaliza)
    if (btnAgregar && vaPorWhatsapp(p)) {
      document.getElementById('productoOpciones').innerHTML =
        '<p class="text-body-md font-body-md text-on-surface-variant">Escribinos y un asesor te ayuda a definir el diseño, el color y el talle.</p>';
      btnAgregar.innerHTML = `<span translate="no" class="material-symbols-outlined text-[18px]">chat</span> Conversar por WhatsApp`;
      btnAgregar.addEventListener('click', () => window.open(linkWhatsapp(p), '_blank', 'noopener'));
    } else if (btnAgregar) {
      btnAgregar.addEventListener('click', () => {
        if (!producto) return;

        // Si hay variantes de color y no seleccionaron, advertir
        if (coloresUnicos.length > 0 && !colorSel) {
          btnAgregar.textContent = '⚠ Seleccioná un color';
          setTimeout(() => {
            btnAgregar.innerHTML = `Agregar al carrito <span translate="no" class="material-symbols-outlined text-[18px]">shopping_bag</span>`;
          }, 1500);
          return;
        }

        // Si hay variantes de talle y no seleccionaron, advertir
        if (tallesUnicos.length > 0 && !talleSel) {
          btnAgregar.textContent = '⚠ Seleccioná un talle';
          setTimeout(() => {
            btnAgregar.innerHTML = `Agregar al carrito <span translate="no" class="material-symbols-outlined text-[18px]">shopping_bag</span>`;
          }, 1500);
          return;
        }

        const carrito = getCarrito();
        const idx = carrito.findIndex(
          i => i.producto_id === producto.id && i.color === colorSel && i.talle === talleSel
        );
        if (idx >= 0) {
          carrito[idx].cantidad += 1;
        } else {
          carrito.push({
            producto_id:     producto.id,
            nombre_producto: producto.nombre,
            imagen_url:      imagenActual,
            precio_unitario: producto.precio,
            color:           colorSel,
            talle:           talleSel,
            cantidad:        1,
          });
        }
        saveCarrito(carrito);

        btnAgregar.innerHTML = `<span translate="no" class="material-symbols-outlined text-[20px]">check</span> ¡Agregado al carrito!`;
        setTimeout(() => {
          btnAgregar.innerHTML = `Agregar al carrito <span translate="no" class="material-symbols-outlined text-[18px]">shopping_bag</span>`;
        }, 1500);
      });
    }
  }

  // Convierte nombre de color a CSS aproximado (heurística simple para el TP)
  function colorToCSS(nombre) {
    const map = {
      'negro': '#0f1420', 'black': '#0f1420', 'midnight black': '#0f1420',
      'blanco': '#ffffff', 'white': '#ffffff', 'chalk white': '#ffffff',
      'gris': '#888', 'grey': '#888', 'gray': '#888', 'concrete grey': '#888',
      'rojo': '#dc2626', 'red': '#dc2626',
      'azul': '#2563eb', 'blue': '#2563eb', 'azul-marino': '#1e2a4a', 'melange': '#b5b5b5',
      'verde': '#16a34a', 'green': '#16a34a',
      'rosa': '#f9a8d4', 'celeste': '#7dd3fc', 'amarillo': '#facc15', 'naranja': '#f97316', 'violeta': '#7c3aed',
      'bordo': '#7f1d1d', 'bordó': '#7f1d1d', 'beige': '#e7d8bd', 'marron': '#78350f', 'marrón': '#78350f',
    };
    return map[nombre.toLowerCase()] || '#eceef0';
  }

  // ── Navbar hrefs ──────────────────────────────────────────────────────────
  document.querySelectorAll('nav a, header a').forEach(a => {
    const icon = a.querySelector('.material-symbols-outlined');
    if (icon?.textContent.trim() === 'shopping_bag') a.href = '/Pedidos/PedidosPages/PedidosCarrito.html';
    if (icon?.textContent.trim() === 'person') a.href = '/Seguridad/SeguridadPages/SeguridadLogin.html';
  });

  cargarProducto();
})();
