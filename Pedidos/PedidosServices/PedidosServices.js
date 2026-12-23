'use strict';

// =============================================================================
// Pedidos/PedidosServices/PedidosServices.js
// Lógica de negocio del módulo Pedidos (CU-009 a CU-019, CU-032, CU-033 y CU-035).
// No conoce Express ni req/res. Accede a PostgreSQL vía pool.
// =============================================================================

const pool = require('../../config/db');
const {
  subirImagenProductoCloudinary,
  eliminarImagenCloudinary,
} = require('./PedidosImagenesService');

// ─────────────────────────────────────────────────────────────────────────────
// Diagrama de estados (AGENTS.md §6, regla 8)
// pendiente → confirmado → en_preparacion → enviado → entregado
// cualquier estado no-final → cancelado
// entregado y cancelado son FINALES (no admiten nuevas transiciones)
// ─────────────────────────────────────────────────────────────────────────────
const TRANSICIONES_VALIDAS = {
  pendiente:      ['confirmado', 'cancelado'],
  confirmado:     ['en_preparacion', 'cancelado'],
  en_preparacion: ['enviado', 'cancelado'],
  enviado:        ['entregado', 'cancelado'],
  entregado:      [],   // estado final
  cancelado:      [],   // estado final
};

// CU-033 — Lo que hace falta tener para armar un pedido
const PREPARACION = ['ropa_base', 'dtf', 'disenos'];
function validarPreparacion(listos) {
  if (!Array.isArray(listos) || !listos.every(l => PREPARACION.includes(l))) {
    throw Object.assign(new Error('Preparación inválida'), { status: 400 });
  }
  return [...new Set(listos)];
}

// Búsqueda de productos: cada palabra puede estar en cualquier parte del nombre o la
// categoría, en cualquier orden y sin importar acentos ("dama remera", "basica").
const TEXTO_PRODUCTO = `TRANSLATE(LOWER(p.nombre || ' ' || COALESCE(p.categoria, '')), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')`;
const palabrasBuscadas = busqueda => busqueda.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().split(/\s+/).filter(Boolean).map(palabra => `%${palabra}%`);

// ─────────────────────────────────────────────────────────────────────────────
// CU-009 — Visualizar catálogo de productos
// Retorna productos activos con sus variantes e imagen principal.
// Acepta filtro de texto opcional (búsqueda por nombre o categoría).
// ─────────────────────────────────────────────────────────────────────────────
async function listarProductos(busqueda = '') {
  const res = await pool.query(
    `SELECT
       p.id,
       p.nombre,
       p.descripcion,
       p.categoria,
       p.tipo_tela,
       p.precio,
       p.precio_texto,
       p.activo,
       -- Imagen principal
       (SELECT url FROM producto_imagenes
        WHERE producto_id = p.id
        ORDER BY es_principal DESC, orden, id LIMIT 1)                                          AS imagen_principal,
       -- Variantes disponibles como JSON agregado
       COALESCE(
         json_agg(
           json_build_object(
             'id',     pv.id,
             'color',  pv.color,
             'talle',  pv.talle,
             'stock',  pv.stock
           ) ORDER BY pv.color, pv.talle
         ) FILTER (WHERE pv.id IS NOT NULL),
         '[]'
       )                                                  AS variantes
     FROM productos p
     LEFT JOIN producto_variantes pv ON pv.producto_id = p.id
     WHERE p.activo = true
       AND ${TEXTO_PRODUCTO} LIKE ALL($1::text[])
     GROUP BY p.id
     ORDER BY p.creado_en DESC`,
    [palabrasBuscadas(busqueda)]
  );
  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-019 (admin) — Listar TODOS los productos (activos e inactivos)
// Usado en PedidosAdminProductos.html para gestión de productos.
// ─────────────────────────────────────────────────────────────────────────────
async function listarProductosAdmin(busqueda = '') {
  const res = await pool.query(
    `SELECT
       p.id, p.nombre, p.descripcion, p.categoria, p.tipo_tela, p.precio, p.precio_texto, p.activo,
       (SELECT url FROM producto_imagenes
        WHERE producto_id = p.id ORDER BY es_principal DESC, orden, id LIMIT 1) AS imagen_principal,
       (SELECT COUNT(*) FROM producto_imagenes WHERE producto_id = p.id)::int AS total_imagenes,
       (SELECT COALESCE(json_agg(json_build_object('color', color, 'talle', talle) ORDER BY id), '[]')
        FROM producto_variantes WHERE producto_id = p.id) AS variantes
     FROM productos p
     WHERE ${TEXTO_PRODUCTO} LIKE ALL($1::text[])
     ORDER BY p.creado_en DESC`,
    [palabrasBuscadas(busqueda)]
  );
  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-009 — Obtener un producto por ID (para la página de detalle)
// ─────────────────────────────────────────────────────────────────────────────
async function obtenerProductoPorId(id) {
  const res = await pool.query(
    `SELECT
       p.id, p.nombre, p.descripcion, p.categoria, p.tipo_tela, p.precio, p.precio_texto, p.activo,
       COALESCE(
         json_agg(
           json_build_object('id', pv.id, 'color', pv.color, 'talle', pv.talle, 'stock', pv.stock)
           ORDER BY pv.color, pv.talle
         ) FILTER (WHERE pv.id IS NOT NULL), '[]'
       ) AS variantes,
       COALESCE((
          SELECT json_agg(
            json_build_object('id', pi2.id, 'url', pi2.url, 'es_principal', pi2.es_principal, 'orden', pi2.orden)
            ORDER BY pi2.es_principal DESC, pi2.orden, pi2.id
          ) FROM producto_imagenes pi2 WHERE pi2.producto_id = p.id), '[]'
        ) AS imagenes
     FROM productos p
     LEFT JOIN producto_variantes pv ON pv.producto_id = p.id
     WHERE p.id = $1
     GROUP BY p.id`,
    [id]
  );
  if (res.rows.length === 0) {
    const err = new Error('Producto no encontrado');
    err.status = 404;
    throw err;
  }
  return res.rows[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-015 (admin) — Crear producto
// ─────────────────────────────────────────────────────────────────────────────
async function crearProducto({ nombre, descripcion, categoria, tipo_tela, precio, precio_texto, colores, talles }) {
  if (!nombre || precio == null) {
    const err = new Error('nombre y precio son obligatorios');
    err.status = 400;
    throw err;
  }
  const res = await pool.query(
    `WITH nuevo AS (
       INSERT INTO productos (nombre, descripcion, categoria, tipo_tela, precio, precio_texto)
       VALUES ($1, $2, $3, $4, $5, $7)
       RETURNING *
     ), variantes AS (
       INSERT INTO producto_variantes (producto_id, color, talle)
       SELECT nuevo.id, v.color, v.talle
       FROM nuevo, jsonb_to_recordset($6) AS v(color TEXT, talle TEXT)
     )
     SELECT * FROM nuevo`,
    [nombre.trim(), descripcion || null, categoria || null, tipo_tela || null, precio,
     JSON.stringify(armarVariantes(colores, talles)), validarPrecioTexto(precio, precio_texto)]
  );
  return res.rows[0];
}

// Precio en palabras o rango: solo con precio 0, para que nadie lo compre online por otro monto
function validarPrecioTexto(precio, texto) {
  if (texto == null) return null;
  if (typeof texto !== 'string' || !texto.trim() || texto.trim().length > 60 || Number(precio) !== 0) {
    throw Object.assign(new Error('El precio en palabras puede tener hasta 60 letras'), { status: 400 });
  }
  return texto.trim();
}

// Todas las combinaciones de color y talle. Si una de las dos listas está vacía, queda sin completar.
function armarVariantes(colores = [], talles = []) {
  const [cs, ts] = [[colores, 50], [talles, 10]].map(([lista, largo]) => {
    if (!Array.isArray(lista) || lista.length > 30 || !lista.every(x => typeof x === 'string' && x.trim() && x.trim().length <= largo)) {
      throw Object.assign(new Error('Revisá los colores y talles: hasta 30 de cada uno, y cada talle de hasta 10 letras'), { status: 400 });
    }
    return [...new Set(lista.map(x => x.trim()))];
  });
  if (cs.length + ts.length === 0) return [];
  return (cs.length ? cs : [null]).flatMap(color => (ts.length ? ts : [null]).map(talle => ({ color, talle })));
}

// Los pedidos guardan color y talle como texto, así que cambiar las variantes no los altera
async function reemplazarVariantes(productoId, variantes) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM producto_variantes WHERE producto_id = $1', [productoId]);
    await client.query(
      `INSERT INTO producto_variantes (producto_id, color, talle)
       SELECT $1, v.color, v.talle FROM jsonb_to_recordset($2) AS v(color TEXT, talle TEXT)`,
      [productoId, JSON.stringify(variantes)]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-016 (admin) — Actualizar producto
// ─────────────────────────────────────────────────────────────────────────────
async function actualizarProducto(id, { nombre, descripcion, categoria, tipo_tela, precio, precio_texto, activo, colores, talles }) {
  const precioTexto = validarPrecioTexto(precio, precio_texto);
  const variantes = (colores || talles) && armarVariantes(colores, talles); // valida antes de guardar nada
  const res = await pool.query(
    `UPDATE productos
     SET nombre        = COALESCE($1, nombre),
         descripcion   = COALESCE($2, descripcion),
         categoria     = COALESCE($3, categoria),
         tipo_tela     = COALESCE($4, tipo_tela),
         precio        = COALESCE($5, precio),
         precio_texto  = CASE WHEN $5::numeric IS NULL THEN precio_texto ELSE $8 END,
         activo        = COALESCE($6, activo),
         actualizado_en = NOW()
     WHERE id = $7
     RETURNING *`,
    [nombre || null, descripcion || null, categoria || null, tipo_tela || null,
     precio ?? null, activo ?? null, id, precioTexto]
  );
  if (res.rows.length === 0) {
    const err = new Error('Producto no encontrado');
    err.status = 404;
    throw err;
  }
  if (variantes) await reemplazarVariantes(id, variantes);
  return res.rows[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-016 (admin) — Agregar imagen a un producto
// ─────────────────────────────────────────────────────────────────────────────
async function agregarImagenProducto(productoId, file) {
  const imagen = await subirImagenProductoCloudinary(file);
  try {
    const res = await pool.query(
      `INSERT INTO producto_imagenes (producto_id, url, cloudinary_public_id, orden)
       VALUES ($1, $2, $3, (SELECT COALESCE(MAX(orden), 0) + 1 FROM producto_imagenes WHERE producto_id = $1))
       RETURNING id, url`,
      [productoId, imagen.url, imagen.publicId]
    );
    return res.rows[0];
  } catch (err) {
    try {
      await eliminarImagenCloudinary(imagen.publicId);
    } catch (cleanupError) {
      console.error('[pedidos] No se pudo limpiar la imagen de Cloudinary tras fallar el guardado:', cleanupError.message);
    }
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-016 (admin) — Ordenar las imágenes de un producto (la primera es la principal)
// ─────────────────────────────────────────────────────────────────────────────
async function ordenarImagenesProducto(productoId, ids) {
  const res = await pool.query(
    `UPDATE producto_imagenes
     SET orden        = COALESCE(array_position($2::int[], id), cardinality($2::int[]) + 1),
         es_principal = (id = ($2::int[])[1])
     WHERE producto_id = $1
       AND EXISTS (SELECT 1 FROM producto_imagenes WHERE producto_id = $1 AND id = ($2::int[])[1])`,
    [productoId, ids]
  );
  return res.rowCount > 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-016 (admin) — Eliminar imagen de un producto
// ─────────────────────────────────────────────────────────────────────────────
async function eliminarImagenProducto(productoId, imagenId) {
  const imagen = await pool.query(
    'SELECT id, url, cloudinary_public_id FROM producto_imagenes WHERE id = $1 AND producto_id = $2',
    [imagenId, productoId]
  );
  if (imagen.rows.length === 0) return null;

  const imagenGuardada = imagen.rows[0];
  if (imagenGuardada.cloudinary_public_id) {
    await eliminarImagenCloudinary(imagenGuardada.cloudinary_public_id);
  }

  const res = await pool.query(
    'DELETE FROM producto_imagenes WHERE id = $1 AND producto_id = $2 RETURNING id, url',
    [imagenId, productoId]
  );
  return res.rows[0] || null;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-010 — Carrito guardado en la cuenta del usuario
// El carrito del visitante vive en localStorage del browser.
// El navegador trabaja con su copia y la sincroniza con la cuenta (config/config.js),
// así el cliente ve el mismo carrito en cualquier dispositivo. Se guarda solo qué eligió:
// nombre, precio e imagen salen siempre del producto.
// ─────────────────────────────────────────────────────────────────────────────
async function guardarCarritoUsuario(usuarioId, items) {
  const carrito = items.map(i => ({
    producto_id: Number(i?.producto_id), cantidad: Number(i?.cantidad), color: i?.color || null, talle: i?.talle || null,
  }));
  const valido = carrito.length <= 100 && carrito.every(i =>
    [i.producto_id, i.cantidad].every(n => Number.isInteger(n) && n > 0 && n < 2 ** 31) &&
    [i.color, i.talle].every(t => t === null || (typeof t === 'string' && t.length <= 50)));
  if (!valido) throw Object.assign(new Error('Carrito inválido'), { status: 400 });

  await pool.query(`UPDATE usuarios SET carrito = $1 WHERE id = $2`, [JSON.stringify(carrito), usuarioId]);
}

async function obtenerCarritoUsuario(usuarioId) {
  const res = await pool.query(
    `SELECT p.id AS producto_id, p.nombre AS nombre_producto, p.precio::float AS precio_unitario,
            c.color, c.talle, c.cantidad,
            (SELECT url FROM producto_imagenes
             WHERE producto_id = p.id ORDER BY es_principal DESC, orden, id LIMIT 1) AS imagen_url
     FROM usuarios u
     CROSS JOIN LATERAL ROWS FROM (
       jsonb_to_recordset(u.carrito) AS (producto_id INT, color TEXT, talle TEXT, cantidad INT)
     ) WITH ORDINALITY AS c(producto_id, color, talle, cantidad, orden)
     JOIN productos p ON p.id = c.producto_id AND p.activo
     WHERE u.id = $1
     ORDER BY c.orden`,
    [usuarioId]
  );
  return res.rows;
}

// Valida los productos de un pedido y calcula el total.
// En la tienda el precio sale siempre de la base: el que manda el navegador se puede alterar
async function armarLineas(client, items, { ventaManual, pedidoId }) {
  const lineas = [];
  for (const item of items) {
    // Al editar, lo que ya estaba conserva su producto y su foto aunque hoy no esté a la venta
    const anterior = item.id && pedidoId && (await client.query(
      `SELECT producto_id, imagen_url FROM pedido_items WHERE id = $1 AND pedido_id = $2`, [Number(item.id) || 0, pedidoId]
    )).rows[0];
    if (item.id && pedidoId && !anterior) {
      throw Object.assign(new Error('El pedido cambió mientras lo editabas. Cerrá la ventana y volvé a abrirlo.'), { status: 409 });
    }
    const prodRes = await client.query(
      `SELECT p.id, p.nombre, p.categoria, p.precio, p.activo,
              COUNT(pv.color) > 0 AND NOT COALESCE(BOOL_OR(pv.color = $2), false) AS falta_color,
              COUNT(pv.talle) > 0 AND NOT COALESCE(BOOL_OR(pv.talle = $3), false) AS falta_talle
       FROM productos p
       LEFT JOIN producto_variantes pv ON pv.producto_id = p.id
       WHERE p.id = $1
       GROUP BY p.id`,
      [anterior ? null : item.producto_id, item.color || null, item.talle || null]
    );
    const prod = anterior ? { id: anterior.producto_id, nombre: '', activo: true } : prodRes.rows[0] || (ventaManual && !item.producto_id && item.detalle ? { id: null, nombre: '', activo: true } : undefined);
    const nombre = ventaManual ? [prod?.nombre, item.detalle].filter(Boolean).join(' — ') : prod?.nombre;
    const precio = ventaManual ? Math.round(Number(item.precio_unitario) * 100) / 100 : Number(prod?.precio);
    const cantidad = Number(item.cantidad);
    if (ventaManual && prod && !(precio > 0)) {
      throw Object.assign(new Error(`Falta el precio de "${nombre}"`), { status: 400 });
    }
    if (ventaManual && nombre.length > 150) {
      throw Object.assign(new Error('El detalle del producto es muy largo'), { status: 400 });
    }
    if (!prod?.activo || !(precio > 0)) {
      throw Object.assign(new Error(`Producto "${item.nombre_producto || item.producto_id}" no disponible para compra online`), { status: 400 });
    }
    // Misma regla que esPersonalizado en PedidosProductoCard.js
    if (!ventaManual && /personaliz/i.test(`${prod.categoria} ${prod.nombre}`)) {
      throw Object.assign(new Error(`"${prod.nombre}" es personalizado y se coordina por WhatsApp. Sacalo del carrito para seguir.`), { status: 400 });
    }
    if ((prod.falta_color && (!ventaManual || item.color)) || (prod.falta_talle && (!ventaManual || item.talle))) {
      throw Object.assign(new Error(`Falta elegir color o talle en "${prod.nombre}".${ventaManual ? '' : ' Sacalo del carrito y volvé a agregarlo.'}`), { status: 400 });
    }
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      throw Object.assign(new Error('La cantidad tiene que ser un número entero mayor a 0'), { status: 400 });
    }
    if (anterior && (!nombre || (item.color || '').length > 50 || (item.talle || '').length > 10)) {
      throw Object.assign(new Error('Cada producto necesita una descripción, y el talle puede tener hasta 10 letras'), { status: 400 });
    }
    lineas.push({ prod, nombre, imagen_url: anterior ? anterior.imagen_url : item.imagen_url, color: item.color, talle: item.talle, precio, cantidad });
  }
  const total = Math.round(lineas.reduce((s, l) => s + l.precio * l.cantidad, 0) * 100) / 100;
  if (total >= 1e8) throw Object.assign(new Error('El total del pedido es demasiado grande'), { status: 400 });
  return { lineas, total };
}

// Guarda los productos con sus datos al momento de la compra.
// En este modelo de negocio (impresión DTF bajo demanda), no hay stock pre-fabricado.
// Guardamos el color y talle que eligió el cliente como datos de personalización.
async function insertarLineas(client, pedidoId, lineas) {
  for (const { prod, nombre, imagen_url, color, talle, precio, cantidad } of lineas) {
    await client.query(
      `INSERT INTO pedido_items
         (pedido_id, producto_id, nombre_producto, imagen_url, color, talle,
          precio_unitario, cantidad, subtotal)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [pedidoId, prod.id, nombre, imagen_url || null, color || null, talle || null,
       precio, cantidad, precio * cantidad]
    );
  }
}

// Envío: null = sin definir, 0 = bonificado, mayor a 0 = lo paga el cliente y suma al total
function validarEnvio(envio) {
  if (envio == null) return null;
  const monto = Math.round(Number(envio) * 100) / 100;
  if (!(monto >= 0 && monto < 1e7)) throw Object.assign(new Error('Revisá el importe del envío'), { status: 400 });
  return monto;
}

const notasManual = notas => ['Cargado a mano', notas].filter(Boolean).join(': ');

// ─────────────────────────────────────────────────────────────────────────────
// CU-011 — Generar pedido
// Precondición: el carrito no está vacío y el usuario está autenticado.
// Usa transacción real: BEGIN → crea pedido → inserta items desnormalizados
// → elimina carrito temporal → COMMIT.
// Solo limpia el carrito si todo salió bien (ROLLBACK en caso contrario).
// ─────────────────────────────────────────────────────────────────────────────
// ventaManual: la carga un admin (ej. venta por WhatsApp). Puede fijar el precio, vender
// personalizados o algo que no está en el catálogo (item.detalle), y dejar color, talle,
// email y WhatsApp sin completar.
async function generarPedido({ usuarioId, datosCliente, items, ventaManual = false, preparacion = [], envio, alCrear }) {
  const listos = validarPreparacion(preparacion);
  if (!items || items.length === 0) {
    const err = new Error('El carrito está vacío');
    err.status = 400;
    throw err;
  }

  const {
    nombre_cliente, cuil, whatsapp, email, direccion, codigo_postal, notas
  } = datosCliente;

  if (!nombre_cliente || (!ventaManual && (!whatsapp || !email))) {
    const err = new Error(ventaManual ? 'Falta el nombre del cliente' : 'nombre_cliente, whatsapp y email son obligatorios');
    err.status = 400;
    throw err;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { lineas, total: totalProductos } = await armarLineas(client, items, { ventaManual });
    const montoEnvio = ventaManual ? validarEnvio(envio) : null;
    const total = totalProductos + (montoEnvio || 0);

    // Crear pedido en estado 'pendiente'
    const pedidoRes = await client.query(
      `INSERT INTO pedidos
         (usuario_id, nombre_cliente, cuil, whatsapp, email, direccion, codigo_postal, estado, total, notas, preparacion, envio)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pendiente',$8,$9,$10,$11)
       RETURNING id`,
      [usuarioId, nombre_cliente, cuil || null, whatsapp || null,
       email || null, direccion || null, codigo_postal || null, total,
       ventaManual ? notasManual(notas) : null, listos, montoEnvio]
    );
    const pedidoId = pedidoRes.rows[0].id;

    await insertarLineas(client, pedidoId, lineas);

    // La compra vacía el carrito de la cuenta (la carga manual de un admin no es su compra)
    if (!ventaManual) await client.query(`UPDATE usuarios SET carrito = '[]' WHERE id = $1`, [usuarioId]);

    await alCrear?.(client, pedidoId, total);
    await client.query('COMMIT');
    return { pedidoId, total };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-038 — Modificar pedido (admin): datos del cliente, productos y total.
// Corre dentro de la transacción de Pagos, que guarda la seña y los pagos junto.
// ─────────────────────────────────────────────────────────────────────────────
async function editarPedido(client, { pedidoId, datosCliente, items, envio }) {
  const { rows: [pedido] } = await client.query(`SELECT estado, notas FROM pedidos WHERE id = $1 FOR UPDATE`, [pedidoId]);
  if (!pedido) throw Object.assign(new Error('Pedido no encontrado'), { status: 404 });
  if (pedido.estado === 'cancelado') throw Object.assign(new Error('Un pedido cancelado no se puede editar'), { status: 409 });

  const { nombre_cliente, whatsapp, email, direccion, notas } = datosCliente;
  if (!nombre_cliente) throw Object.assign(new Error('Falta el nombre del cliente'), { status: 400 });
  if (items.length === 0) throw Object.assign(new Error('El pedido necesita al menos un producto'), { status: 400 });

  const { lineas, total: totalProductos } = await armarLineas(client, items, { ventaManual: true, pedidoId });
  const montoEnvio = validarEnvio(envio);
  const total = totalProductos + (montoEnvio || 0);
  await client.query(`DELETE FROM pedido_items WHERE pedido_id = $1`, [pedidoId]);
  await insertarLineas(client, pedidoId, lineas);
  await client.query(
    `UPDATE pedidos SET nombre_cliente = $2, whatsapp = $3, email = $4, direccion = $5, notas = $6, total = $7, envio = $8, actualizado_en = NOW()
     WHERE id = $1`,
    [pedidoId, nombre_cliente, whatsapp || null, email || null, direccion || null,
     pedido.notas?.startsWith('Cargado a mano') ? notasManual(notas) : notas || null, total, montoEnvio]
  );
  return { estado: pedido.estado, total };
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-012 — Consultar estado de pedido (cliente ve sus propios pedidos)
// ─────────────────────────────────────────────────────────────────────────────
async function obtenerPedidosPorUsuario(usuarioId) {
  const res = await pool.query(
    `SELECT
       p.id, p.estado, p.total, p.envio, p.creado_en, p.actualizado_en,
       p.nombre_cliente, p.whatsapp, p.email, p.direccion,
       (SELECT mp_payment_id FROM pagos
        WHERE pedido_id = p.id AND estado = 'aprobado' AND mp_payment_id IS NOT NULL
        ORDER BY id DESC LIMIT 1) AS mp_operacion,
       COALESCE(
         json_agg(
           json_build_object(
             'id',               pi.id,
             'producto_id',      pi.producto_id,
             'nombre_producto',  pi.nombre_producto,
             'imagen_url',       pi.imagen_url,
             'color',            pi.color,
             'talle',            pi.talle,
             'cantidad',         pi.cantidad,
             'precio_unitario',  pi.precio_unitario,
             'subtotal',         pi.subtotal
           ) ORDER BY pi.id
         ) FILTER (WHERE pi.id IS NOT NULL), '[]'
       ) AS items
     FROM pedidos p
     LEFT JOIN pedido_items pi ON pi.pedido_id = p.id
     WHERE p.usuario_id = $1
       AND p.estado != '__carrito__'
     GROUP BY p.id
     ORDER BY p.creado_en DESC`,
    [usuarioId]
  );
  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-012 — Consultar un pedido específico por ID (verificando que pertenece
// al usuario, para que un cliente no pueda ver pedidos de otros).
// ─────────────────────────────────────────────────────────────────────────────
async function obtenerPedidoPorId(pedidoId, usuarioId = null) {
  const res = await pool.query(
    `SELECT
       p.id, p.usuario_id, p.estado, p.total, p.creado_en,
       p.nombre_cliente, p.cuil, p.whatsapp, p.email, p.direccion, p.codigo_postal,
       COALESCE(
         json_agg(
           json_build_object(
             'id', pi.id, 'nombre_producto', pi.nombre_producto,
             'imagen_url', pi.imagen_url, 'color', pi.color,
             'talle', pi.talle, 'cantidad', pi.cantidad,
             'precio_unitario', pi.precio_unitario, 'subtotal', pi.subtotal
           ) ORDER BY pi.id
         ) FILTER (WHERE pi.id IS NOT NULL), '[]'
       ) AS items
     FROM pedidos p
     LEFT JOIN pedido_items pi ON pi.pedido_id = p.id
     WHERE p.id = $1
       AND p.estado != '__carrito__'
       AND ($2::int IS NULL OR p.usuario_id = $2)
     GROUP BY p.id`,
    [pedidoId, usuarioId]
  );
  if (res.rows.length === 0) {
    const err = new Error('Pedido no encontrado');
    err.status = 404;
    throw err;
  }
  return res.rows[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-013 — Listar pedidos (admin) con filtros de pestaña y búsqueda
// filtroFecha: 'semana' | 'mes' | null (todos)
// busqueda: número de pedido (ID) o nombre de cliente
// ─────────────────────────────────────────────────────────────────────────────
async function listarPedidosAdmin({ filtroFecha = null, busqueda = '' } = {}) {
  let fechaFiltro = null;
  if (filtroFecha === 'semana') {
    fechaFiltro = "NOW() - INTERVAL '7 days'";
  } else if (filtroFecha === 'mes') {
    fechaFiltro = "NOW() - INTERVAL '30 days'";
  }

  const termino = busqueda.trim() ? `%${busqueda.trim()}%` : null;

  // Construimos la query dinámicamente para los filtros opcionales
  const condiciones = [`p.estado != '__carrito__'`];
  const finalParams = [];

  if (fechaFiltro) {
    condiciones.push(`p.creado_en >= ${fechaFiltro}`);
  }

  if (termino) {
    finalParams.push(termino);
    condiciones.push(`(
      p.nombre_cliente ILIKE $${finalParams.length}
      OR CAST(p.id AS TEXT) LIKE $${finalParams.length}
    )`);
  }

  const whereIndexed = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';

  const res = await pool.query(
    `SELECT
       p.id, p.estado, p.total, p.envio, p.creado_en,
       p.nombre_cliente, p.cuil, p.whatsapp, p.email, p.direccion, p.notas, p.preparacion,
       u.usuario AS usuario_login,
       -- cross-module: seña y pagos (los de Mercado Pago, solo si se aprobaron). Lo que
       -- estaba sin pagar deja de contar cuando otro pago ya cubrió todo el pedido
       (SELECT COALESCE(json_agg(json_build_object(
                 'id', pa.id, 'monto', pa.monto, 'metodo', pa.metodo,
                 'sena', COALESCE(pa.notas = 'Seña', false), 'envio', COALESCE(pa.notas = 'Envío', false),
                 'pagado', pa.estado = 'aprobado') ORDER BY pa.id), '[]')
        FROM pagos pa
        WHERE pa.pedido_id = p.id
          AND (pa.estado = 'aprobado' OR (pa.estado = 'pendiente' AND pa.metodo <> 'mercadopago'
            AND p.total > (SELECT COALESCE(SUM(monto), 0) FROM pagos WHERE pedido_id = p.id AND estado = 'aprobado')))) AS cobros,
       COALESCE(
         json_agg(
           json_build_object(
             'id',              pi.id,
             'nombre_producto', pi.nombre_producto,
             'color',           pi.color,
             'talle',           pi.talle,
             'cantidad',        pi.cantidad,
             'precio_unitario', pi.precio_unitario,
             'subtotal',        pi.subtotal
           ) ORDER BY pi.id
         ) FILTER (WHERE pi.id IS NOT NULL), '[]'
       ) AS items
     FROM pedidos p
     LEFT JOIN pedido_items pi ON pi.pedido_id = p.id
     LEFT JOIN usuarios u ON u.id = p.usuario_id
     ${whereIndexed}
     GROUP BY p.id, u.usuario
     ORDER BY p.creado_en DESC`,
    finalParams
  );
  return res.rows;
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-014 — Actualizar estado de pedido (admin)
// Valida el diagrama de estados antes de aplicar la transición.
// ─────────────────────────────────────────────────────────────────────────────
async function actualizarEstadoPedido(pedidoId, nuevoEstado) {
  const estadosValidos = Object.keys(TRANSICIONES_VALIDAS);
  if (!estadosValidos.includes(nuevoEstado)) {
    const err = new Error(`Estado inválido: ${nuevoEstado}`);
    err.status = 400;
    throw err;
  }

  const res = await pool.query(
    `SELECT estado FROM pedidos WHERE id = $1 AND estado != '__carrito__'`,
    [pedidoId]
  );
  if (res.rows.length === 0) {
    const err = new Error('Pedido no encontrado');
    err.status = 404;
    throw err;
  }

  const estadoActual = res.rows[0].estado;
  const transicionesPermitidas = TRANSICIONES_VALIDAS[estadoActual];

  if (!transicionesPermitidas.includes(nuevoEstado)) {
    const err = new Error(
      `Transición inválida: ${estadoActual} → ${nuevoEstado}. ` +
      `Desde "${estadoActual}" solo se puede ir a: [${transicionesPermitidas.join(', ') || 'ninguno (estado final)'}]`
    );
    err.status = 422;
    throw err;
  }

  const updated = await pool.query(
    `UPDATE pedidos
     SET estado = $1, actualizado_en = NOW()
     WHERE id = $2
     RETURNING id, estado, actualizado_en`,
    [nuevoEstado, pedidoId]
  );
  return updated.rows[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-033 — Tildar lo que ya está listo de un pedido (admin)
// ─────────────────────────────────────────────────────────────────────────────
async function actualizarPreparacion(pedidoId, listos) {
  const res = await pool.query(
    `UPDATE pedidos SET preparacion = $1, actualizado_en = NOW()
     WHERE id = $2 AND estado != '__carrito__'
     RETURNING id, preparacion`,
    [validarPreparacion(listos), pedidoId]
  );
  if (res.rows.length === 0) throw Object.assign(new Error('Pedido no encontrado'), { status: 404 });
  return res.rows[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// CU-027 — Métricas para el Dashboard
// ─────────────────────────────────────────────────────────────────────────────
async function obtenerMetricasPedidos() {
  const resPedidos = await pool.query(`SELECT COUNT(*) AS total FROM pedidos WHERE estado != '__carrito__'`);
  const pedidosTotales = parseInt(resPedidos.rows[0].total, 10);

  const resEstados = await pool.query(`
    SELECT estado, COUNT(*) as cantidad
    FROM pedidos
    WHERE estado != '__carrito__'
    GROUP BY estado
  `);
  
  return {
    pedidosTotales,
    pedidosPorEstado: resEstados.rows
  };
}

module.exports = {
  // CU-009
  listarProductos,
  listarProductosAdmin,
  obtenerProductoPorId,
  crearProducto,
  actualizarProducto,
  // CU-010
  guardarCarritoUsuario,
  obtenerCarritoUsuario,
  // CU-011
  generarPedido,
  // CU-038
  editarPedido,
  // CU-012 (también usado por cross-module en ClientesServices)
  obtenerPedidosPorUsuario,
  obtenerPedidoPorId,
  // CU-013
  listarPedidosAdmin,
  // CU-014
  actualizarEstadoPedido,
  actualizarPreparacion,
  // CU-027 (Dashboard)
  obtenerMetricasPedidos,
  // Diagrama de estados exportado para uso del frontend
  TRANSICIONES_VALIDAS,
  agregarImagenProducto,
  eliminarImagenProducto,
  ordenarImagenesProducto,
};
