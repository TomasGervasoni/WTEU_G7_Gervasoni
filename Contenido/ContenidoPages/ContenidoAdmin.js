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
  const verMas  = document.getElementById('verMas');
  const PRIMEROS = 6;
  let reels = [];
  let orden = 'vistas';
  let todos = false;

  function mostrar() {
    botones.forEach(b => b.setAttribute('aria-pressed', b.dataset.orden === orden));
    lista.innerHTML = [...reels].sort((a, b) => (b[orden] ?? -1) - (a[orden] ?? -1)).slice(0, todos ? undefined : PRIMEROS).map((r, i) => {
      const fecha  = new Date(r.fecha).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
      const nombre = escHtml(r.titulo === 'Sin texto' ? `Reel del ${fecha}` : r.titulo);
      return `
      <li>
        <a href="${escHtml(r.link)}" target="_blank" rel="noopener" class="relative block rounded-xl overflow-hidden bg-[#0f1420] text-white">
          ${r.tapa ? `<img src="${escHtml(r.tapa)}" alt="${nombre}" loading="lazy" class="w-full aspect-[4/5] object-cover object-[50%_12%]">` : `<span class="flex items-center justify-center w-full aspect-[4/5] p-4 text-center">${nombre}</span>`}
          <span class="absolute top-0 left-0 w-9 h-9 flex items-center justify-center rounded-br-xl bg-[#0f1420] font-headline-md font-bold">${i + 1}</span>
          <span class="flex flex-wrap items-baseline justify-between gap-x-2 px-3 py-2 text-xs sm:text-sm">
            <span><strong class="font-headline-md text-xl">${numero(r.vistas)}</strong> vistas</span>
            <span>${numero(r.me_gusta)} me gusta</span>
          </span>
        </a>
      </li>`;
    }).join('') || '<li class="col-span-full py-10 text-center text-on-surface-variant">Todavía no hay reels publicados</li>';
    verMas.hidden = todos || reels.length <= PRIMEROS;
    verMas.textContent = `Ver los otros ${reels.length - PRIMEROS}`;
  }
  botones.forEach(b => b.addEventListener('click', () => { orden = b.dataset.orden; mostrar(); }));
  verMas.addEventListener('click', () => {
    todos = true;
    mostrar();
    lista.children[PRIMEROS].querySelector('a').focus(); // el botón desaparece: el foco sigue en el primero nuevo
  });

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
    mostrar();
  } catch (err) {
    perfil.textContent = err.message || 'No se pudo cargar Instagram';
  }
})();
