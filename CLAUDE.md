@AGENTS.md

# Cómo se trabaja en este proyecto

- **Módulos nuevos autorizados** (excepción a AGENTS.md §8): Insumos, Asistente, Contenido y WhatsApp (pestaña CRM). Mismas capas que los demás.
- **Una conversación, un módulo, una rama** (`etapa-N-nombre`) y un PR. Nunca trabajar en `main`.
- Antes de programar: mostrar en pocas líneas qué cambia, en qué archivos y el riesgo. Esperar el OK.
- Leer solo los archivos del módulo en curso. No recorrer todo el repositorio.
- El cambio más chico que funcione. Sin capas, opciones ni archivos "por las dudas".
- Terminado = `npm test` en verde, más una prueba de lo nuevo en `pruebas/`. Necesita una base local `town_test`, que borra y recrea; se indica en `TEST_DATABASE_URL`. Si no hay Postgres, correr `node --test pruebas/reglas.test.js` y dejar el resto a GitHub.
- Si una prueba falla dos veces por lo mismo, parar y explicar. Nunca borrar, saltear ni aflojar una prueba para que pase.
- No tocar sin permiso: `pruebas/reglas.test.js`, `.github/`, `.claude/`, migraciones existentes y dependencias.
- Plata, stock, permisos y sesiones se calculan en el servidor. La IA propone y una persona aprueba. Única excepción: por WhatsApp puede cargar un pedido `pendiente` con precio de la base, si el cliente lo confirmó. Cobros y precios de personalizados: siempre una persona.
- Nunca mandar a un proveedor de IA contraseñas, CUIL, direcciones ni datos de pago.
- Más de 5 archivos con el plan ya aprobado: usar el agente `codificador`.
- Cada PR termina con un diagrama Mermaid del recorrido Page → Adapter → Service → base, explicado en 5 líneas simples, y cómo volver atrás.
