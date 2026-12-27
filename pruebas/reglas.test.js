'use strict';

// Prohibiciones del proyecto: si una se rompe, el PR no se puede mezclar.
// Para cambiar una regla hace falta el OK de Tomás.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const RAIZ = path.join(__dirname, '..');
const leer = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
// Incluye lo que todavía no se commiteó
const archivos = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: RAIZ, encoding: 'utf8' })
  .split('\n').filter(f => f && fs.existsSync(path.join(RAIZ, f)));
const js = archivos.filter(f => f.endsWith('.js') && !/^(pruebas|\.claude)\//.test(f));
const capa = nombre => js.filter(f => new RegExp(`^(\\w+)/\\1${nombre}/`).test(f));
const contenedores = js.filter(f => /^(\w+)\/\1Contenedor\.js$/.test(f));

const sinFallas = (lista, regla) => assert.deepEqual(lista, [], `${regla}:\n  ${lista.join('\n  ')}`);

const DEPENDENCIAS = ['bcrypt', 'cookie-parser', 'cors', 'dotenv', 'exceljs', 'express', 'jsonwebtoken', 'jszip', 'multer', 'nodemon', 'pg'];

// Únicas rutas que se pueden usar sin iniciar sesión
const PUBLICAS = [
  'Pedidos get /productos', 'Pedidos get /productos/:id',
  'Pagos post /mp/webhook', 'Pagos get /mp/retorno',
  'Seguridad post /registro', 'Seguridad post /autenticacion', 'Seguridad get /logout',
  'Seguridad post /recuperar-password', 'Seguridad post /cambiar-password',
];

test('capas: solo los Services acceden a la base', () => {
  const fuera = [...capa('Adapters'), ...capa('Pages'), ...capa('Components'), ...contenedores, 'app.js'];
  sinFallas(fuera.filter(f => /config\/db|require\(['"]pg['"]\)|\bpool\.(query|connect)/.test(leer(f))), 'SQL fuera de un Service');
});

test('capas: los Services no conocen Express', () => {
  // SeguridadServices tiene los middlewares de sesión, según AGENTS.md §6.4
  const services = capa('Services').filter(f => f !== 'Seguridad/SeguridadServices/SeguridadServices.js');
  sinFallas(services.filter(f => /require\(['"]express['"]\)|\breq\.(body|params|query|cookies)\b|\bres\.json\(/.test(leer(f))), 'Service que usa req/res');
});

test('capas: un Service ajeno se importa con su motivo', () => {
  const fallas = [];
  for (const f of [...capa('Adapters'), ...capa('Services')]) {
    const lineas = leer(f).split('\n');
    lineas.forEach((l, i) => {
      const ajeno = l.match(/require\(['"]\.\.\/\.\.\/(\w+)\/\w+Services\//);
      if (ajeno && ajeno[1] !== f.split('/')[0] && !lineas.slice(Math.max(0, i - 12), i + 1).some(x => x.includes('cross-module'))) fallas.push(`${f}:${i + 1}`);
    });
  }
  sinFallas(fallas, 'Falta el comentario "// cross-module: <motivo>"');
});

test('seguridad: toda ruta pide sesión, salvo las públicas', () => {
  const fallas = [];
  for (const f of contenedores) {
    const modulo = f.split('/')[0];
    const codigo = leer(f).replace(/^\s*\/\/.*$/gm, '');
    const todoAdmin = /router\.use\(\s*requireAuth\s*,\s*requireRole\('administrador'\)\s*\)/.test(codigo);
    for (const [, metodo, ruta, resto] of codigo.matchAll(/router\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]([\s\S]*?)\);/g)) {
      const id = `${modulo} ${metodo} ${ruta}`;
      if (todoAdmin || PUBLICAS.includes(id)) continue;
      if (!resto.includes('requireAuth')) fallas.push(id);
      else if (/^\/admin\b/.test(ruta) && !resto.includes("requireRole('administrador')")) fallas.push(`${id} (falta el rol)`);
    }
  }
  sinFallas(fallas, 'Ruta sin protección');
});

test('seguridad: el SQL usa parámetros, nunca datos pegados en el texto', () => {
  // Fragmentos fijos que el propio código arma; los valores van siempre como $1, $2…
  const FIJOS = ['TEXTO_PRODUCTO', 'fechaFiltro', 'whereIndexed', 'where', "condiciones.join(' AND ')", 'FECHA_VENTA', 'MES_ACTUAL'];
  const fallas = [];
  for (const f of capa('Services')) {
    const codigo = leer(f);
    for (const [, sql] of codigo.matchAll(/\.query\(\s*`([^`]*)`/g)) {
      for (const [, expr] of sql.matchAll(/\$\{([^}]*)\}/g)) if (!FIJOS.includes(expr.trim())) fallas.push(`${f}: \${${expr}}`);
    }
    if (/\.query\(\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`]*`)\s*\+/.test(codigo)) fallas.push(`${f}: texto + texto`);
  }
  sinFallas(fallas, 'SQL armado con texto');
});

test('seguridad: sin claves ni archivos .env en el repositorio', () => {
  sinFallas(archivos.filter(f => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.env.example')), 'Archivo .env versionado');
  const clave = /APP_USR-\d{6,}|TEST-\d{10,}-|sk-ant-[\w-]{10,}|nvapi-[\w-]{20,}|AIza[\w-]{35}|gh[pousr]_\w{30,}|github_pat_\w{20,}|postgres(ql)?:\/\/[^\s:'"]+:[^\s@'"]+@(?!localhost|127\.0\.0\.1|db\b)|-----BEGIN [A-Z ]*PRIVATE KEY/;
  const texto = archivos.filter(f => /\.(js|json|html|md|sql|ya?ml|example)$/.test(f));
  sinFallas(texto.filter(f => clave.test(leer(f))), 'Parece haber una clave real');
});

test('seguridad: sin eval y sin token de sesión en el navegador', () => {
  sinFallas(js.filter(f => /\beval\(|new Function\(/.test(leer(f))), 'Usa eval');
  sinFallas(js.filter(f => /(localStorage|sessionStorage)\.setItem\(\s*['"][^'"]*(token|jwt|sesion)/i.test(leer(f))), 'Guarda el token en el navegador');
});

test('stack: ninguna dependencia nueva sin permiso', () => {
  const { dependencies, devDependencies } = JSON.parse(leer('package.json'));
  sinFallas(Object.keys({ ...dependencies, ...devDependencies }).filter(d => !DEPENDENCIAS.includes(d)), 'Dependencia no autorizada');
});
