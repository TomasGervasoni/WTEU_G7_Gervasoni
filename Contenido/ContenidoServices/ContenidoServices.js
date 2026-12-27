'use strict';

// =============================================================================
// Contenido/ContenidoServices/ContenidoServices.js
// Perfil y reels de Instagram. Los junta cada hora el repo estampas-liturgicas,
// que ya tiene el token: así Town no guarda ninguna clave de Instagram.
// =============================================================================

const DATOS = 'https://raw.githubusercontent.com/TomasGervasoni/estampas-liturgicas/datos/instagram.json';

async function obtenerInstagram() {
  try {
    const respuesta = await fetch(DATOS, { signal: AbortSignal.timeout(8000) });
    if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status}`);
    const { actualizado, perfil, reels } = await respuesta.json();
    // El archivo viene de afuera: un link que no sea de Instagram no llega al panel
    return { actualizado, perfil, reels: reels.filter(r => r.link.startsWith('https://www.instagram.com/')) };
  } catch (err) {
    console.error('[contenido]', err.message);
    throw Object.assign(new Error('No se pudieron leer los datos de Instagram. Probá de nuevo en unos minutos.'), { status: 502 });
  }
}

module.exports = { obtenerInstagram };
