'use strict';

// Lo que ya funciona y no se puede romper. Borra y recrea la base de prueba,
// por eso solo acepta una base local cuyo nombre termine en _test.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const url = new URL(process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/town_test');
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) {
  throw new Error('Las pruebas solo corren en una base local cuyo nombre termine en _test');
}
// Se fijan antes de cargar la app para que un .env con datos reales no los pise
Object.assign(process.env, {
  DATABASE_URL: url.href, DB_SSL: 'false', JWT_SECRET: 'solo-para-pruebas', NODE_ENV: 'test',
  MP_ACCESS_TOKEN: '', MP_WEBHOOK_SECRET: 'solo-para-pruebas', GMAIL_USUARIO: '', GMAIL_CLAVE_APP: '',
  CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '',
  CORS_ORIGINS: 'https://town.test',
});

const pool = require('../config/db');
const app = require('../app');
const DB = path.join(__dirname, '..', 'db');
let servidor, base, productoId;
const cookies = {};

async function pedir(ruta, { metodo = 'GET', como, datos, origen = 'https://town.test' } = {}) {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(origen && { Origin: origen }), ...(como && { Cookie: cookies[como] }) },
    body: datos && JSON.stringify(datos),
  });
  return { estado: r.status, cookie: r.headers.get('set-cookie'), datos: await r.json().catch(() => null) };
}

async function crearUsuario(usuario) {
  const alta = await pedir('/api/v1/seguridad/registro', { metodo: 'POST', datos: { usuario, nombre: usuario, email: `${usuario}@prueba.test`, password: 'Prueba-1234' } });
  assert.equal(alta.estado, 201, JSON.stringify(alta.datos));
}
async function ingresar(usuario) {
  const r = await pedir('/api/v1/seguridad/autenticacion', { metodo: 'POST', datos: { usuario, password: 'Prueba-1234' } });
  assert.equal(r.estado, 200, JSON.stringify(r.datos));
  assert.match(r.cookie, /HttpOnly/i);
  cookies[usuario] = r.cookie.split(';')[0];
}
const comprar = (como, item) => pedir('/api/v1/pedidos', {
  metodo: 'POST', como,
  datos: { datosCliente: { nombre_cliente: 'Ana', whatsapp: '5493510000000', email: 'ana@prueba.test' }, items: [{ producto_id: productoId, cantidad: 2, ...item }] },
});

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  const migraciones = fs.readdirSync(path.join(DB, 'migrations')).filter(f => /^\d+_.*\.sql$/.test(f)).sort();
  for (const f of ['init.sql', ...migraciones.map(m => `migrations/${m}`)]) await pool.query(fs.readFileSync(path.join(DB, f), 'utf8'));
  ({ rows: [{ id: productoId }] } = await pool.query(`INSERT INTO productos (nombre, categoria, precio) VALUES ('Remera de prueba', 'Hombre', 15000) RETURNING id`));
  await new Promise(ok => { servidor = app.listen(0, '127.0.0.1', ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
  for (const u of ['ana', 'beto', 'jefa']) await crearUsuario(u);
  await pool.query(`UPDATE usuarios SET rol = 'administrador' WHERE usuario = 'jefa'`);
  for (const u of ['ana', 'beto', 'jefa']) await ingresar(u);
});
after(async () => { servidor?.close(); await pool.end(); });

test('el catálogo se ve sin iniciar sesión', async () => {
  const r = await pedir('/api/v1/pedidos/productos');
  assert.equal(r.estado, 200);
  assert.match(JSON.stringify(r.datos), /Remera de prueba/);
});

test('el precio sale de la base aunque el navegador mande otro', async () => {
  const r = await comprar('ana', { precio: 1, precio_unitario: 1 });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  assert.equal(Number(r.datos.total), 30000);
});

test('no se compra sin sesión ni con cantidades inválidas', async () => {
  assert.equal((await comprar(undefined)).estado, 401);
  for (const cantidad of [0, -1, 1.5]) assert.equal((await comprar('ana', { cantidad })).estado, 400);
});

test('un cliente no ve pedidos ajenos', async () => {
  const { datos: { pedidoId } } = await comprar('ana');
  assert.equal((await pedir(`/api/v1/pedidos/${pedidoId}`, { como: 'ana' })).estado, 200);
  assert.ok([403, 404].includes((await pedir(`/api/v1/pedidos/${pedidoId}`, { como: 'beto' })).estado));
});

test('el panel es solo para administradores', async () => {
  for (const ruta of ['/api/v1/dashboard', '/api/v1/clientes', '/api/v1/pedidos/admin/listado', '/api/v1/cancelacion']) {
    assert.equal((await pedir(ruta)).estado, 401, ruta);
    assert.equal((await pedir(ruta, { como: 'ana' })).estado, 403, ruta);
    assert.equal((await pedir(ruta, { como: 'jefa' })).estado, 200, ruta);
  }
});

test('MercadoPago: un aviso sin firma válida se rechaza', async () => {
  const r = await pedir('/api/v1/pagos/mp/webhook?type=payment&data.id=123', { metodo: 'POST', datos: {}, origen: null });
  assert.equal(r.estado, 401);
});

test('contenido: solo administradores, y el ranking sale de Instagram', async t => {
  const ruta = '/api/v1/contenido/admin/instagram';
  delete process.env.IG_TOKEN_LECTURA;
  assert.equal((await pedir(ruta)).estado, 401);
  assert.equal((await pedir(ruta, { como: 'ana' })).estado, 403);
  assert.equal((await pedir(ruta, { como: 'jefa' })).estado, 503);

  process.env.IG_TOKEN_LECTURA = 'token-de-prueba';
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; delete process.env.IG_TOKEN_LECTURA; });
  let conVistas = true;
  const reel = { id: '1', caption: 'Perrito\nmás texto', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/1/', timestamp: '2026-12-24T12:00:00+0000', like_count: 7 };
  globalThis.fetch = (url, opciones) => {
    if (!String(url).startsWith('https://graph.facebook.com/')) return real(url, opciones);
    assert.doesNotMatch(String(url), /token-de-prueba/);
    if (!String(url).includes('ids=')) return Promise.resolve(Response.json({ username: 'town', followers_count: 5, media_count: 2, media: { data: [reel, { id: '2', media_product_type: 'FEED' }] } }));
    return Promise.resolve(conVistas
      ? Response.json({ 1: { insights: { data: [{ values: [{ value: 90 }] }] } } })
      : Response.json({ error: { code: 10, message: 'sin permiso' } }, { status: 400 }));
  };
  const r = await pedir(ruta, { como: 'jefa' });
  assert.equal(r.estado, 200, JSON.stringify(r.datos));
  assert.equal(r.datos.perfil.seguidores, 5);
  assert.deepEqual(r.datos.reels.map(x => [x.titulo, x.vistas, x.me_gusta]), [['Perrito', 90, 7]]);
  conVistas = false;
  assert.deepEqual((await pedir(ruta, { como: 'jefa' })).datos.reels.map(x => [x.vistas, x.me_gusta]), [[null, 7]]);
});

test('las páginas son públicas y el código del servidor no', async () => {
  for (const ruta of ['/Pedidos/PedidosPages/PedidosCatalogo.html', '/Pedidos/PedidosComponents/PedidosHeader.js', '/Dashboard/DashboardComponents/DashboardMenu.js', '/config/config.js']) {
    assert.equal((await fetch(base + ruta)).status, 200, ruta);
  }
  for (const ruta of ['/Seguridad/SeguridadServices/SeguridadServices.js', '/Pagos/PagosAdapters/PagosAdapters.js', '/Pedidos/PedidosContenedor.js', '/config/db.js', '/.env']) {
    assert.equal((await fetch(base + ruta)).status, 404, ruta);
  }
});

test('otra página no puede escribir usando la sesión de un usuario', async () => {
  const guardar = origen => pedir('/api/v1/pedidos/carrito', { metodo: 'POST', como: 'ana', datos: { items: [] }, origen });
  assert.equal((await guardar('https://otra.test')).estado, 403);
  assert.equal((await guardar(null)).estado, 403);
  assert.ok((await guardar('https://town.test')).estado < 300);
});

test('las páginas no cargan JavaScript de otros sitios', async () => {
  const raiz = path.join(__dirname, '..');
  const paginas = fs.readdirSync(raiz, { recursive: true }).filter(f => f.endsWith('.html') && !f.includes('node_modules'));
  assert.ok(paginas.length >= 15);
  for (const f of paginas) assert.doesNotMatch(fs.readFileSync(path.join(raiz, f), 'utf8'), /<script[^>]+src=["'](https?:)?\/\//i, f);
  for (const css of ['town.css', 'town-ingreso.css']) assert.equal((await fetch(`${base}/imagenes/app/${css}`)).status, 200);
});
