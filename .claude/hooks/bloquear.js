'use strict';

// Frena acciones peligrosas antes de que Claude Code las ejecute (salida 2 = bloqueado).
// shortcut: filtra por texto y no cubre todo; la barrera real es la rama main protegida en GitHub.
const { tool_name: herramienta, tool_input: datos = {} } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const archivo = (datos.file_path || '').replace(/\\/g, '/');
const comando = datos.command || '';

const reglas = [
  [/(^|\/)\.env(?!\.example)[^/]*$/.test(archivo), 'los .env tienen claves reales'],
  [herramienta !== 'Read' && /\/(pruebas\/reglas\.test\.js|\.claude\/(settings|hooks)|\.github\/)/.test(archivo), 'cambiar las protecciones necesita el OK de Tomás'],
  [herramienta === 'Edit' && /\/db\/(init\.sql|migrations\/)/.test(archivo), 'las migraciones aplicadas no se editan: creá una nueva'],
  [/(^|[\s"'=/])\.env(?!\.example)\b/.test(comando), 'los .env tienen claves reales'],
  [/\bgit\s+push\b.*(--force|\s-f\b|\bmain\b|--no-verify)/.test(comando), 'a main se llega solo por PR'],
  [/\bgit\s+(reset\s+--hard|clean\s+-\w*f)/.test(comando), 'borra trabajo sin guardar'],
  [/\brm\s+-\w*[rf]/.test(comando) && !/\brm\s+-\w+\s+(\.\/)?(node_modules|public)\/?\s*$/.test(comando), 'borrado en masa'],
  [/\b(DROP\s+(TABLE|SCHEMA|DATABASE)|TRUNCATE)\b/i.test(comando), 'borra datos de la base'],
  [/\bdocker\s+compose\s+down\b.*(\s-v\b|--volumes)/.test(comando), 'borra la base local'],
  [/\bnpm\s+(install|i|add)\s+(?!-)\S/.test(comando), 'no se suman dependencias sin permiso'],
  [/neon\.tech/.test(comando), 'la base de producción no se toca desde Claude'],
];
const motivo = reglas.find(([frena]) => frena)?.[1];
if (motivo) {
  console.error(`Bloqueado: ${motivo}. Pedile permiso a Tomás; no busques otra forma de hacerlo.`);
  process.exit(2);
}
