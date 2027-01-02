'use strict';

// Aviso para instalar la tienda como app en iPhone: texto según el navegador.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const codigo = fs.readFileSync(path.join(__dirname, '..', 'Pedidos', 'PedidosComponents', 'PedidosInstalar.js'), 'utf8');

function aviso(userAgent) {
  let html = '';
  const nada = { addEventListener() {}, remove() {} };
  vm.runInNewContext(codigo, {
    navigator: { userAgent }, matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null },
    window: { addEventListener() {} },
    document: { body: { insertAdjacentHTML: (_, h) => { html += h; } }, getElementById: () => html && nada },
  });
  return html;
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

test('Safari de iOS 26 nombra los tres puntos', () => {
  const h = aviso(IPHONE + ' Version/26.0 Mobile/15E148 Safari/604.1');
  assert.match(h, /tres puntos/);
});

test('Safari anterior nombra Compartir abajo', () => {
  const h = aviso(IPHONE + ' Version/18.6 Mobile/15E148 Safari/604.1');
  assert.match(h, /Compartir<\/strong> abajo/);
});

test('Chrome de iPhone nombra Compartir arriba', () => {
  const h = aviso(IPHONE + ' CriOS/131.0 Mobile/15E148 Safari/604.1');
  assert.match(h, /arriba a la derecha/);
});

test('Ningún aviso lleva flecha', () => {
  assert.doesNotMatch(aviso(IPHONE + ' Version/26.0 Mobile/15E148 Safari/604.1'), /arrow_|flechaInstalar/);
});

test('Desde Instagram pide abrirla en Safari', () => {
  const h = aviso(IPHONE + ' Mobile/15E148 Instagram 360.0');
  assert.match(h, /abrila en <strong>Safari/);
});

test('En Android no muestra nada hasta que el navegador ofrece instalar', () => {
  assert.equal(aviso('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36'), '');
});
