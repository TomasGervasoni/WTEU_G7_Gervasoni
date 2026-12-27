'use strict';

// =============================================================================
// Contenido/ContenidoServices/ContenidoServices.js
// Lee el perfil y los reels de Instagram. No publica, cambia ni borra nada.
// =============================================================================

const GRAPH  = 'https://graph.facebook.com/v26.0';
const CUENTA = '17841479378394490'; // @townurbanstyle

const falla = (status, mensaje) => Object.assign(new Error(mensaje), { status });

async function consultar(ruta, params) {
  let respuesta, datos;
  try {
    respuesta = await fetch(`${GRAPH}/${ruta}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${process.env.IG_TOKEN_LECTURA.trim()}` },
      signal:  AbortSignal.timeout(8000),
    });
    datos = await respuesta.json();
  } catch (err) {
    console.error('[contenido] Instagram no respondió:', err.message);
    throw falla(502, 'Instagram no responde. Probá de nuevo en unos minutos.');
  }
  if (!respuesta.ok) {
    console.error('[contenido] Instagram respondió', respuesta.status, datos.error?.code, datos.error?.message);
    throw falla(502, datos.error?.code === 190
      ? 'La conexión con Instagram venció. Hay que generar un token nuevo.'
      : 'Instagram rechazó la consulta. Probá de nuevo en unos minutos.');
  }
  return datos;
}

// Las vistas piden un permiso aparte: si falta, el resto se muestra igual
async function obtenerVistas(ids) {
  if (ids.length === 0) return {};
  try {
    const datos = await consultar('', { ids: ids.join(','), fields: 'insights.metric(views)' });
    return Object.fromEntries(ids.map(id => [id, datos[id]?.insights?.data?.[0]?.values?.[0]?.value]));
  } catch {
    return {};
  }
}

async function obtenerInstagram() {
  if (!process.env.IG_TOKEN_LECTURA?.trim()) throw falla(503, 'Instagram todavía no está conectado.');

  // shortcut: mira las últimas 50 publicaciones, paginar cuando el ranking necesite más
  const perfil = await consultar(CUENTA, {
    fields: 'username,followers_count,media_count,media.limit(50){id,caption,media_product_type,permalink,thumbnail_url,timestamp,like_count}',
  });
  const reels  = (perfil.media?.data || []).filter(m => m.media_product_type === 'REELS');
  const vistas = await obtenerVistas(reels.map(r => r.id));

  return {
    perfil: { usuario: perfil.username, seguidores: perfil.followers_count, publicaciones: perfil.media_count },
    reels: reels.map(r => ({
      titulo:   (r.caption || '').split('\n')[0] || 'Sin texto',
      link:     r.permalink,
      tapa:     r.thumbnail_url || null,
      fecha:    r.timestamp,
      vistas:   vistas[r.id] ?? null,
      me_gusta: r.like_count ?? null, // no viene si la cuenta los oculta
    })),
  };
}

module.exports = { obtenerInstagram };
