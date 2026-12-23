'use strict';

// =============================================================================
// Dashboard/DashboardServices/DashboardExcel.js
// Arma el Excel del histórico (CU-031): una hoja Resumen y una hoja por mes con
// sus cobros, sus pedidos y sus gráficos.
// =============================================================================

const ExcelJS = require('exceljs');
const JSZip   = require('jszip'); // la misma que usa exceljs

const ESTADOS = {
  pendiente: 'Pendiente', confirmado: 'Confirmado', en_preparacion: 'En Preparación',
  enviado: 'Enviado', entregado: 'Entregado', cancelado: 'Cancelado',
};
const METODOS = { mercadopago: 'Mercado Pago', transferencia: 'Transferencia', efectivo: 'Efectivo', otro: 'Otro' };
const PESOS   = '"$"#,##0.00';
const HOJA    = { views: [{ showGridLines: false }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } };
const TITULO  = { name: 'Calibri', size: 16, bold: true };
const CABECERA = {
  font: { name: 'Calibri', bold: true, color: { argb: 'FFFFFFFF' } },
  fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F1420' } },
};

// Excel no guarda huso horario: se le pasa la hora de Argentina (UTC-3 todo el año)
const enArgentina = fecha => new Date(new Date(fecha).getTime() - 3 * 60 * 60 * 1000);
const mesDe       = fecha => enArgentina(fecha).toISOString().slice(0, 7);
const sumar       = pagos => pagos.reduce((s, p) => s + Number(p.monto), 0);

function nombreMes(mes) {
  const [anio, numero] = mes.split('-').map(Number);
  const nombre = new Date(Date.UTC(anio, numero - 1, 1)).toLocaleDateString('es-AR', { month: 'long', timeZone: 'UTC' });
  return `${nombre[0].toUpperCase()}${nombre.slice(1)} ${anio}`;
}

// Escribe una tabla con cabecera desde (fila, columna) y devuelve la próxima fila libre
function tabla(hoja, fila, columna, cabecera, filas, formatos = {}) {
  [cabecera, ...filas].forEach((valores, i) => valores.forEach((valor, j) => {
    const celda = hoja.getCell(fila + i, columna + j);
    celda.value = valor;
    if (i === 0) Object.assign(celda, CABECERA);
    else {
      if (formatos[j]) celda.numFmt = formatos[j];
      celda.alignment = { vertical: 'top', horizontal: formatos[j] === PESOS ? 'right' : 'left', wrapText: typeof valor === 'string' && valor.includes('\n') };
    }
  }));
  return fila + filas.length + 1;
}

// Un gráfico de barras sobre dos columnas de la hoja: textos y valores
const grafico = (hoja, titulo, columnas, desdeFila, datos, posicion, formato = PESOS) =>
  ({ hoja: hoja.name, titulo, columnas, desdeFila, datos, posicion, formato });

function hojaDelMes(libro, mes, pagos, pedidos, masVendidos, graficos) {
  const hoja = libro.addWorksheet(nombreMes(mes), HOJA);
  [22, 18, 26, 18, 44, 16, 16, 24, 40].forEach((ancho, i) => { hoja.getColumn(i + 1).width = ancho; });
  hoja.getCell('A1').value = nombreMes(mes);
  hoja.getCell('A1').font  = TITULO;

  const porMetodo = Object.entries(METODOS).map(([clave, texto]) => [texto, sumar(pagos.filter(p => p.metodo === clave))]);
  tabla(hoja, 3, 1, ['Cobrado en el mes', 'Monto'], [...porMetodo, ['TOTAL', sumar(pagos)]], { 1: PESOS });
  ['A8', 'B8'].forEach(c => { hoja.getCell(c).font = { name: 'Calibri', bold: true }; });

  const porEstado = Object.entries(ESTADOS).map(([clave, texto]) => [texto, pedidos.filter(p => p.estado === clave).length]);
  tabla(hoja, 11, 1, ['Pedidos del mes', 'Cantidad'], porEstado);

  // Datos del gráfico por día, a la derecha de las tablas
  const [anio, numero] = mes.split('-').map(Number);
  const porDia = Array.from({ length: new Date(Date.UTC(anio, numero, 0)).getUTCDate() }, (_, i) =>
    [i + 1, sumar(pagos.filter(p => enArgentina(p.actualizado_en).getUTCDate() === i + 1))]);
  tabla(hoja, 3, 11, ['Día', 'Cobrado'], porDia, { 1: PESOS });
  hoja.getColumn(12).width = 16;

  graficos.push(
    grafico(hoja, 'Cobrado por día', ['K', 'L'], 4, porDia, [2, 2, 5, 19]),
    grafico(hoja, 'Pedidos por estado', ['A', 'B'], 12, porEstado, [5, 2, 9, 19], '0'),
  );

  // Más vendidos: a la derecha de los datos por día
  hoja.getColumn(14).width = 44;
  hoja.getColumn(16).width = 16;
  tabla(hoja, 3, 14, ['Productos más vendidos', 'Unidades', 'Monto'], masVendidos, { 2: PESOS });
  if (masVendidos.length) {
    graficos.push(grafico(hoja, 'Productos más vendidos (unidades)', ['N', 'O'], 4, masVendidos, [13, 15, 17, 34], '0'));
  }

  hoja.getCell('A21').value = 'Cobros';
  hoja.getCell('A21').font  = { name: 'Calibri', size: 13, bold: true };
  const libre = tabla(hoja, 22, 1,
    ['Fecha de cobro', 'Pedido', 'Cliente', 'Forma de pago', 'Operación de Mercado Pago', 'Monto'],
    pagos.map(p => [enArgentina(p.actualizado_en), p.pedido_id, p.nombre_cliente, METODOS[p.metodo], p.mp_payment_id || '', Number(p.monto)]),
    { 0: 'dd/mm/yyyy hh:mm', 5: PESOS });

  hoja.getCell(libre + 1, 1).value = 'Pedidos';
  hoja.getCell(libre + 1, 1).font  = { name: 'Calibri', size: 13, bold: true };
  tabla(hoja, libre + 2, 1,
    ['Fecha del pedido', 'Pedido', 'Cliente', 'WhatsApp', 'Productos', 'Estado', 'Total', 'Usuario', 'Anotaciones'],
    pedidos.map(p => [
      enArgentina(p.creado_en), p.id, p.nombre_cliente, p.whatsapp || '',
      p.items.map(i => `${i.cantidad} × ${[i.nombre_producto, i.color, i.talle].filter(Boolean).join(' / ')}`).join('\n'),
      ESTADOS[p.estado], Number(p.total), p.usuario_login || '', p.notas || '',
    ]),
    { 0: 'dd/mm/yyyy hh:mm', 6: PESOS });
}

const xml = texto => String(texto).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function xmlGrafico(g) {
  const hasta = g.desdeFila + g.datos.length - 1;
  const rango = col => xml(`'${g.hoja}'!$${col}$${g.desdeFila}:$${col}$${hasta}`);
  const puntos = j => `<c:ptCount val="${g.datos.length}"/>${g.datos.map((d, i) => `<c:pt idx="${i}"><c:v>${xml(d[j])}</c:v></c:pt>`).join('')}`;
  const eje = (id, cruza, pos, resto) => `<c:${resto.tipo}><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${resto.lineas}<c:numFmt formatCode="${xml(resto.formato)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cruza}"/></c:${resto.tipo}>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart>
<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="es-AR" sz="1200" b="1"/><a:t>${xml(g.titulo)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>
<c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>
<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${xml(g.titulo)}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="16A34A"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>
<c:cat><c:strRef><c:f>${rango(g.columnas[0])}</c:f><c:strCache>${puntos(0)}</c:strCache></c:strRef></c:cat>
<c:val><c:numRef><c:f>${rango(g.columnas[1])}</c:f><c:numCache><c:formatCode>General</c:formatCode>${puntos(1)}</c:numCache></c:numRef></c:val></c:ser>
<c:gapWidth val="60"/><c:axId val="1"/><c:axId val="2"/></c:barChart>
${eje(1, 2, 'b', { tipo: 'catAx', lineas: '', formato: 'General' })}
${eje(2, 1, 'l', { tipo: 'valAx', lineas: '<c:majorGridlines><c:spPr><a:ln><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>', formato: g.formato === '0' ? '0' : '"$"#,##0' })}
</c:plotArea><c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
}

// exceljs no hace gráficos: se agregan al archivo ya armado (un .xlsx es un zip con XML)
async function agregarGraficos(buffer, hojas, graficos) {
  const zip = await JSZip.loadAsync(buffer);
  const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const relaciones = lista => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lista.join('')}</Relationships>`;
  let tipos = '';
  let numero = 0;

  for (const [i, hoja] of hojas.entries()) {
    const n = i + 1;
    const propios = graficos.filter(g => g.hoja === hoja).map(g => ({ ...g, id: ++numero }));
    propios.forEach(g => {
      zip.file(`xl/charts/chart${g.id}.xml`, xmlGrafico(g));
      tipos += `<Override PartName="/xl/charts/chart${g.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`;
    });
    tipos += `<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;

    const punto = (tag, col, fila) => `<xdr:${tag}><xdr:col>${col}</xdr:col><xdr:colOff>100000</xdr:colOff><xdr:row>${fila}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;
    zip.file(`xl/drawings/drawing${n}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${propios.map((g, j) => `<xdr:twoCellAnchor>${punto('from', g.posicion[0], g.posicion[1])}${punto('to', g.posicion[2], g.posicion[3])}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${j + 2}" name="${xml(g.titulo)}" descr="${xml(g.titulo)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${RELS}" r:id="rId${j + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`).join('')}</xdr:wsDr>`);
    zip.file(`xl/drawings/_rels/drawing${n}.xml.rels`, relaciones(propios.map((g, j) => `<Relationship Id="rId${j + 1}" Type="${RELS}/chart" Target="../charts/chart${g.id}.xml"/>`)));
    zip.file(`xl/worksheets/_rels/sheet${n}.xml.rels`, relaciones([`<Relationship Id="rId1" Type="${RELS}/drawing" Target="../drawings/drawing${n}.xml"/>`]));
    const ruta = `xl/worksheets/sheet${n}.xml`;
    zip.file(ruta, (await zip.file(ruta).async('string')).replace('</worksheet>', `<drawing xmlns:r="${RELS}" r:id="rId1"/></worksheet>`));
  }

  const indice = '[Content_Types].xml';
  zip.file(indice, (await zip.file(indice).async('string')).replace('</Types>', `${tipos}</Types>`));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/**
 * @param {Object[]} pedidos - Filas de listarPedidosAdmin()
 * @param {Object[]} pagos   - Filas de listarPagos({ estado: 'aprobado' })
 * @param {Function} masVendidosDe - (mes 'AAAA-MM') => filas de obtenerMasVendidos()
 */
async function armarExcelMensual(pedidos, pagos, masVendidosDe) {
  const meses = [...new Set([...pedidos.map(p => mesDe(p.creado_en)), ...pagos.map(p => mesDe(p.actualizado_en))])].sort();
  if (meses.length === 0) meses.push(mesDe(new Date()));

  const libro = new ExcelJS.Workbook();
  libro.creator = 'WTEU Admin';
  const graficos = [];

  const resumen = libro.addWorksheet('Resumen', HOJA);
  [22, 18, 18].forEach((ancho, i) => { resumen.getColumn(i + 1).width = ancho; });
  resumen.getCell('A1').value = 'Ventas por mes';
  resumen.getCell('A1').font  = TITULO;
  const filas = meses.map(mes => [
    nombreMes(mes),
    sumar(pagos.filter(p => mesDe(p.actualizado_en) === mes)),
    pedidos.filter(p => mesDe(p.creado_en) === mes).length,
  ]);
  const libre = tabla(resumen, 3, 1, ['Mes', 'Cobrado', 'Pedidos'], filas, { 1: PESOS });
  resumen.getRow(libre).values = ['TOTAL', sumar(pagos), pedidos.length];
  resumen.getRow(libre).font   = { name: 'Calibri', bold: true };
  resumen.getCell(libre, 2).numFmt = PESOS;
  graficos.push(grafico(resumen, 'Cobrado por mes', ['A', 'B'], 4, filas, [4, 2, 14, 22]));

  // El mes más nuevo primero
  for (const mes of [...meses].reverse()) {
    hojaDelMes(libro, mes,
      pagos.filter(p => mesDe(p.actualizado_en) === mes),
      pedidos.filter(p => mesDe(p.creado_en) === mes),
      (await masVendidosDe(mes)).map(p => [p.nombre, p.unidades, p.total]),
      graficos);
  }
  return agregarGraficos(await libro.xlsx.writeBuffer(), libro.worksheets.map(h => h.name), graficos);
}

module.exports = { armarExcelMensual };
