'use strict';

// =============================================================================
// Contenido/ContenidoPages/ContenidoAdmin.js
// Perfil de Instagram y ranking de reels por vistas o por me gusta.
// =============================================================================
(async function () {
  const perfil  = document.getElementById('perfil');
  const lista   = document.getElementById('listaReels');
  const botones = document.querySelectorAll('.btn-orden');
  const numero  = n => n == null ? '—' : n.toLocaleString('es-AR');
  const escHtml = str => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let reels = [];

  function mostrar(orden) {
    botones.forEach(b => b.setAttribute('aria-pressed', b.dataset.orden === orden));
    lista.innerHTML = [...reels].sort((a, b) => (b[orden] ?? -1) - (a[orden] ?? -1)).map((r, i) => `
      <li class="flex flex-wrap sm:flex-nowrap items-center gap-4 py-3 border-t border-outline-variant">
        <span class="w-6 text-center font-headline-md text-[20px] font-bold text-primary">${i + 1}</span>
        ${r.tapa ? `<img src="${escHtml(r.tapa)}" alt="" loading="lazy" class="w-12 h-20 object-cover rounded">` : '<span class="w-12 h-20 rounded bg-surface-container"></span>'}
        <a href="${escHtml(r.link)}" target="_blank" rel="noopener" class="flex-1 min-w-0 text-primary font-semibold hover:underline [overflow-wrap:anywhere]">${escHtml(r.titulo)}
          <span class="block text-xs font-normal text-on-surface-variant">${new Date(r.fecha).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })}</span>
        </a>
        <span class="flex w-full sm:w-auto justify-end gap-6 text-right text-xs text-on-surface-variant">
          <span><strong class="block text-base text-primary">${numero(r.vistas)}</strong>vistas</span>
          <span><strong class="block text-base text-primary">${numero(r.me_gusta)}</strong>me gusta</span>
        </span>
      </li>`).join('') || '<li class="py-10 text-center text-on-surface-variant">Todavía no hay reels publicados</li>';
  }
  botones.forEach(b => b.addEventListener('click', () => mostrar(b.dataset.orden)));

  try {
    const resp = await fetch(`${window.API_URL}/api/v1/contenido/admin/instagram`, { credentials: 'include' });
    if (resp.status === 401 || resp.status === 403) {
      window.location.href = '/Seguridad/SeguridadPages/SeguridadLogin.html';
      return;
    }
    const datos = await resp.json();
    if (!resp.ok) throw new Error(datos.mensaje);
    reels = datos.reels;
    perfil.textContent = `@${datos.perfil.usuario} · ${numero(datos.perfil.seguidores)} seguidores · ${numero(datos.perfil.publicaciones)} publicaciones`;
    const fecha = new Date(datos.actualizado).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false });
    document.getElementById('actualizado').textContent = `Actualizado el ${fecha}. Se renueva cada hora, más o menos.`;
    document.getElementById('ranking').hidden = false;
    mostrar('vistas');
  } catch (err) {
    perfil.textContent = err.message || 'No se pudo cargar Instagram';
  }
})();
