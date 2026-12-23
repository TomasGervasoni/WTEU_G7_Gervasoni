'use strict';

// Dashboard/DashboardComponents/DashboardAvisosSW.js
// Corre en segundo plano en el dispositivo del administrador y muestra el aviso
// cuando entra un pago, aunque la tienda esté cerrada (CU-026).

const METODOS = { mercadopago: 'Mercado Pago', transferencia: 'Transferencia', efectivo: 'Efectivo' };

self.addEventListener('push', e => e.waitUntil((async () => {
  let titulo = 'Entró un pago';
  let opciones = { body: 'Abrí el panel para ver el pedido.' }; // si la sesión venció
  try {
    const resp = await fetch('/api/v1/pagos/admin/avisos/ultimo-cobro', { credentials: 'include' });
    const { cobro } = await resp.json();
    if (cobro) {
      const monto = Number(cobro.monto).toLocaleString('es-AR', { maximumFractionDigits: 2 });
      titulo = `Entraron $${monto}`;
      opciones = { body: `Pedido #${cobro.pedido_id} de ${cobro.nombre_cliente} · ${METODOS[cobro.metodo] || 'Otro medio'}`, tag: `cobro-${cobro.id}` };
    }
  } catch { /* sin conexión: queda el aviso general */ }
  await self.registration.showNotification(titulo, { icon: '/imagenes/app/town-192.png', ...opciones });
})()));

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow('/Pedidos/PedidosPages/PedidosAdminListado.html'));
});
