'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const probar = (tool_name, tool_input) => spawnSync('node', [path.join(__dirname, '..', '.claude', 'hooks', 'bloquear.js')], { input: JSON.stringify({ tool_name, tool_input }) }).status;

test('bloquea lo peligroso', () => {
  for (const command of ['git push origin main', 'git push --force', 'cat .env', 'rm -rf Pedidos', 'npm install axios', 'docker compose down -v', 'psql -c "drop table pagos"', 'git reset --hard']) {
    assert.equal(probar('Bash', { command }), 2, command);
  }
  for (const f of ['.env', 'db/migrations/011_pedidos_envio.sql', 'pruebas/reglas.test.js', '.github/workflows/pruebas.yml']) assert.equal(probar('Edit', { file_path: `C:\\town\\${f.replaceAll('/', '\\')}` }), 2, f);
});

test('deja trabajar', () => {
  for (const command of ['git push -u origin etapa-1-recordatorios', 'npm test', 'npm ci', 'npm install', 'cat .env.example', 'docker compose down', 'rm -rf node_modules']) {
    assert.equal(probar('Bash', { command }), 0, command);
  }
  assert.equal(probar('Write', { file_path: '/town/db/migrations/012_insumos.sql' }), 0);
  assert.equal(probar('Edit', { file_path: '/town/Pedidos/PedidosServices/PedidosServices.js' }), 0);
});
