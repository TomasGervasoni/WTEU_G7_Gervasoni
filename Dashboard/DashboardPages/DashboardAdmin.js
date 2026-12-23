'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// DashboardAdmin.js
// Lógica de UI para el Dashboard de Administración
// CU-027 a CU-031
// ─────────────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const response = await fetch(`${window.API_URL}/api/v1/dashboard`, {
            credentials: 'include' // Para enviar la cookie de sesión
        });

        if (response.status === 401 || response.status === 403) {
            window.location.href = '../../Seguridad/SeguridadPages/SeguridadLogin.html';
            return;
        }

        if (!response.ok) throw new Error('Error al obtener datos del dashboard');

        const data = await response.json();
        renderizarDashboard(data);
        iniciarGraficoVentas();

        // Attach event listener for export
        const btnExportar = document.getElementById('btnExportarExcel');
        if (btnExportar) {
            btnExportar.addEventListener('click', () => {
                window.location.href = `${window.API_URL}/api/v1/dashboard/exportar`;
            });
        }
    } catch (error) {
        console.error('Error cargando el dashboard:', error);
        alert('Hubo un error cargando las métricas.');
    }
});

function formatearMoneda(valor) {
    return new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(valor);
}

function renderizarDashboard(data) {
    // 1. KPIs
    document.getElementById('kpiPedidosTotales').textContent = data.pedidosTotales;
    document.getElementById('kpiVentasMes').textContent = formatearMoneda(data.ventasMesActual);
    
    const crec = document.getElementById('kpiVentasCrecimiento');
    if (data.crecimientoVentas >= 0) {
        crec.innerHTML = `<span translate="no" class="material-symbols-outlined text-[14px]">trending_up</span> +${data.crecimientoVentas.toFixed(1)}% vs mes anterior`;
        crec.className = 'text-secondary text-[12px] font-medium mt-1 flex items-center gap-1';
    } else {
        crec.innerHTML = `<span translate="no" class="material-symbols-outlined text-[14px]">trending_down</span> ${data.crecimientoVentas.toFixed(1)}% vs mes anterior`;
        crec.className = 'text-error text-[12px] font-medium mt-1 flex items-center gap-1';
    }

    document.getElementById('kpiClientesActivos').textContent = data.clientesTotales;
    document.getElementById('kpiPagosValidados').textContent = data.eficienciaPagos.toFixed(1) + '%';

    // 2. Gráfico Donut (Pedidos por estado)
    renderizarGraficoDonut(data.pedidosPorEstado, data.pedidosTotales);
}

// ── CU-028 — Gráfico de ventas: período y rango de plata ───────────────────
let mesesVentas = 6;
let serieVentas = [];

function iniciarGraficoVentas() {
    const inputMes = document.getElementById('ventasMes');
    const hoy = new Date();
    inputMes.value = inputMes.max = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    inputMes.addEventListener('change', cargarVentas);

    document.querySelectorAll('.btn-periodo').forEach(btn => btn.addEventListener('click', () => {
        mesesVentas = Number(btn.dataset.meses);
        document.querySelectorAll('.btn-periodo').forEach(b => b.setAttribute('aria-pressed', b === btn));
        const campoMes = document.getElementById('ventasMesCampo');
        campoMes.classList.toggle('hidden', mesesVentas !== 1);
        campoMes.classList.toggle('flex', mesesVentas === 1);
        document.getElementById('ventasTitulo').textContent = mesesVentas === 1 ? 'Ventas por día' : 'Ventas por mes';
        cargarVentas();
    }));
    ['ventasDesde', 'ventasHasta'].forEach(id => document.getElementById(id).addEventListener('input', renderizarGraficoBarras));

    window.addEventListener('resize', () => serieVentas.length && renderizarGraficoBarras());

    cargarVentas();
}

async function cargarVentas() {
    const inputMes = document.getElementById('ventasMes');
    const mes = inputMes.value || inputMes.max;
    const consulta = `meses=${mesesVentas}${mesesVentas === 1 ? `&mes=${mes}` : ''}`;
    cargarVentas.ultima = consulta;
    try {
        const [serie, masVendidos] = await Promise.all(['ventas', 'mas-vendidos'].map(async ruta => {
            const res = await fetch(`${window.API_URL}/api/v1/dashboard/${ruta}?${consulta}`, { credentials: 'include' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        }));
        if (cargarVentas.ultima !== consulta) return; // ya se eligió otro período
        serieVentas = serie;
        renderizarGraficoBarras();
        renderizarMasVendidos(masVendidos, mes);
    } catch (error) {
        console.error('Error cargando las ventas:', error);
        document.getElementById('ventasError').textContent = 'No se pudieron cargar las ventas. Probá de nuevo.';
    }
}

function renderizarMasVendidos(productos, mes) {
    const [anio, numero] = mes.split('-').map(Number);
    document.getElementById('masVendidosPeriodo').textContent = 'Unidades de pedidos cobrados, ' + (mesesVentas === 1
        ? `en ${new Date(anio, numero - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}`
        : `en los últimos ${mesesVentas} meses`);

    const lista = document.getElementById('masVendidos');
    lista.innerHTML = productos.length ? '' : '<li class="text-on-surface-variant">Todavía no hay ventas cobradas en este período.</li>';
    productos.forEach((p, i) => {
        lista.insertAdjacentHTML('beforeend', `
            <li>
                <div class="flex justify-between gap-4 text-sm text-primary mb-1">
                    <span class="[overflow-wrap:anywhere]">${i + 1}. <span data-nombre></span></span>
                    <span class="shrink-0 text-right"><strong>${p.unidades} u.</strong> · ${formatearMoneda(p.total)}</span>
                </div>
                <div class="h-2 rounded bg-surface-container"><div class="h-2 rounded bg-secondary" style="width:${(p.unidades / productos[0].unidades) * 100}%"></div></div>
            </li>`);
        lista.lastElementChild.querySelector('[data-nombre]').textContent = p.nombre;
    });
}

// Tope redondo para que las 4 divisiones del eje sean números enteros
function topeRedondo(valor) {
    const paso = Math.max(valor / 4, 1);
    const base = 10 ** Math.floor(Math.log10(paso));
    return 4 * base * [1, 2, 3, 4, 5, 10].find(n => n * base >= paso);
}

function renderizarGraficoBarras() {
    const error = document.getElementById('ventasError');
    const campoHasta = document.getElementById('ventasHasta').value;
    const desde = Number(document.getElementById('ventasDesde').value);
    const hasta = campoHasta ? Number(campoHasta) : topeRedondo(Math.max(...serieVentas.map(d => d.total), desde + 1));

    if (desde < 0 || hasta <= desde) {
        error.textContent = '“Hasta” tiene que ser mayor que “Desde”.';
        return;
    }
    error.textContent = '';
    document.getElementById('ventasTotal').textContent =
        `Total del período: ${formatearMoneda(serieVentas.reduce((suma, d) => suma + d.total, 0))}`;

    // Ocupa el ancho disponible; si las barras no entran (celular) se desliza y arranca en lo más reciente
    const svg = document.getElementById('chartVentasBarras');
    const total = Math.max(svg.parentElement.clientWidth, 85 + serieVentas.length * (mesesVentas === 1 ? 20 : 38));
    const X0 = 80, X1 = total - 5, Y0 = 310, ALTO = 285;
    let html = '<g class="text-[12px]" fill="#76777c">';
    for (let i = 0; i <= 4; i++) {
        const y = Y0 - (ALTO * i) / 4;
        html += `<line x1="${X0}" y1="${y}" x2="${X1}" y2="${y}" stroke="${i ? '#E2E8F0' : '#191c1e'}"></line>
            <text x="${X0 - 8}" y="${y + 4}" text-anchor="end">${formatearMoneda(desde + ((hasta - desde) * i) / 4)}</text>`;
    }

    const ancho = (X1 - X0) / serieVentas.length;
    serieVentas.forEach((d, i) => {
        const [anio, mes, dia] = d.fecha.split('-').map(Number);
        const fecha = new Date(anio, mes - 1, dia);
        const etiqueta = mesesVentas === 1 ? dia : fecha.toLocaleDateString('es-AR', { month: 'short' });
        const detalle = mesesVentas === 1 ? fecha.toLocaleDateString('es-AR') : `${etiqueta} ${anio}`;
        const alto = ALTO * Math.min(Math.max((d.total - desde) / (hasta - desde), 0), 1);
        const x = X0 + ancho * i;
        // Verde = entra entera en el rango; naranja = la venta supera el "Hasta"
        html += `<rect x="${x + ancho * 0.2}" y="${Y0 - alto}" width="${ancho * 0.6}" height="${alto}" rx="3" fill="${d.total > hasta ? '#f59e0b' : '#22C55E'}"></rect>
            <rect x="${x}" y="${Y0 - ALTO}" width="${ancho}" height="${ALTO}" fill="transparent"><title>${detalle}: ${formatearMoneda(d.total)}</title></rect>
            <text x="${x + ancho / 2}" y="332" text-anchor="middle">${etiqueta}</text>`;
    });
    if (serieVentas.some(d => d.total > hasta)) error.textContent = 'Las barras naranjas superan el “Hasta”.';
    svg.setAttribute('width', total);
    svg.setAttribute('height', 350);
    svg.innerHTML = html + '</g>';
    svg.parentElement.scrollLeft = total;
}

function renderizarGraficoDonut(pedidosPorEstado, total) {
    const svg = document.getElementById('chartPedidosDonut');
    const legend = document.getElementById('chartPedidosLeyenda');
    const totalElem = document.getElementById('chartPedidosTotal');
    
    if (!svg || !legend || !totalElem) return;

    totalElem.textContent = total;
    legend.innerHTML = '';
    
    // Circulo de fondo
    svg.innerHTML = `<circle cx="50" cy="50" r="42" fill="transparent" stroke="#f2f4f6" stroke-width="12"></circle>`;

    if (total === 0) return;

    const COLORS = {
        'entregado': '#22C55E', // verde
        'en_preparacion': '#8b5cf6', // purpura
        'confirmado': '#0ea5e9', // celeste
        'enviado': '#3b82f6', // azul
        'pendiente': '#f59e0b', // naranja
        'cancelado': '#ba1a1a', // rojo
        '__carrito__': '#ccc' // ignorar
    };

    const TITLES = {
        'entregado': 'Entregado',
        'en_preparacion': 'En Prep.',
        'confirmado': 'Confirmado',
        'enviado': 'Enviado',
        'pendiente': 'Pendiente',
        'cancelado': 'Cancelado'
    };

    const circumference = 2 * Math.PI * 42; // r=42 -> 263.89
    let dashOffset = 0;

    pedidosPorEstado.forEach(d => {
        const cantidad = parseInt(d.cantidad, 10);
        const pct = cantidad / total;
        const dashArrayVal = pct * circumference;
        
        const color = COLORS[d.estado] || '#333';
        const title = TITLES[d.estado] || d.estado;

        // SVG Arc
        if (cantidad > 0) {
            svg.innerHTML += `<circle cx="50" cy="50" r="42" fill="transparent" stroke="${color}" stroke-width="12" stroke-dasharray="${dashArrayVal} ${circumference}" stroke-dashoffset="-${dashOffset}"><title>${title}: ${cantidad}</title></circle>`;
            dashOffset += dashArrayVal;
            
            // Legend Item
            legend.innerHTML += `
                <div class="flex items-center gap-2">
                    <div class="w-3 h-3 rounded-full" style="background-color: ${color}"></div>
                    <div class="flex flex-col">
                        <span class="text-[12px] font-semibold text-primary capitalize">${title}</span>
                        <span class="text-[11px] text-on-surface-variant">${cantidad} (${(pct*100).toFixed(0)}%)</span>
                    </div>
                </div>
            `;
        }
    });
}
