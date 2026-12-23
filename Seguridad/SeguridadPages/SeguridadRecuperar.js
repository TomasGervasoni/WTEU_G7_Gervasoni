// =============================================================================
// Seguridad/SeguridadPages/SeguridadRecuperar.js
// JS de página para CU-036 (Recuperar Contraseña).
// Sin código en la dirección pide el email; con el código del mail (#...) pide la clave nueva.
// =============================================================================

(function () {
  'use strict';

  const token     = location.hash.slice(1);
  const formEmail = document.getElementById('formEmail');
  const formClave = document.getElementById('formClave');
  const mensaje   = document.getElementById('mensaje');

  function mostrarMensaje(texto, esError) {
    mensaje.textContent = texto;
    mensaje.className = `mt-6 p-3 text-sm ${esError ? 'bg-error-container text-on-error-container' : 'bg-secondary-fixed text-on-secondary-fixed'}`;
    mensaje.hidden = false;
  }

  // Si el enlace del mail se abre en esta misma pestaña, el navegador no recarga solo
  window.addEventListener('hashchange', () => location.reload());

  if (token) {
    history.replaceState(null, '', location.pathname); // que no quede en el historial
    formEmail.hidden = true;
    formClave.hidden = false;
    document.getElementById('titulo').textContent = 'Nueva contraseña';
    document.getElementById('bajada').textContent = 'Elegí la contraseña con la que vas a ingresar.';
  }

  async function enviar(form, ruta, datos) {
    const boton = form.querySelector('button[type="submit"]');
    boton.disabled = true;
    mensaje.hidden = true;
    try {
      const resp = await fetch(`${window.API_URL}/api/v1/seguridad/${ruta}`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos),
      });
      const data = await resp.json();
      if (resp.ok) form.hidden = true;
      mostrarMensaje(data.mensaje, !resp.ok);
    } catch {
      mostrarMensaje('Error de conexión. Intentá de nuevo.', true);
    } finally {
      boton.disabled = false;
    }
  }

  formEmail.addEventListener('submit', e => {
    e.preventDefault();
    enviar(formEmail, 'recuperar-password', { email: document.getElementById('email').value });
  });

  formClave.addEventListener('submit', e => {
    e.preventDefault();
    const nuevaPassword = document.getElementById('clave').value;
    if (nuevaPassword !== document.getElementById('repetir').value) {
      mostrarMensaje('Las contraseñas no coinciden.', true);
      return;
    }
    enviar(formClave, 'cambiar-password', { token, nuevaPassword });
  });
})();
