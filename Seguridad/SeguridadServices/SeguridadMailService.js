'use strict';

// =============================================================================
// Seguridad/SeguridadServices/SeguridadMailService.js
// Envío de mails por Gmail (CU-036), con una contraseña de aplicación.
// Habla SMTP con node:tls para no sumar librerías (AGENTS.md, sección 2).
// =============================================================================

const tls = require('node:tls');

const base64 = texto => Buffer.from(texto).toString('base64');
const configurado = () => Boolean(process.env.GMAIL_USUARIO && process.env.GMAIL_CLAVE_APP);

async function enviarMail({ para, asunto, html }) {
  const de    = process.env.GMAIL_USUARIO.trim();
  const clave = process.env.GMAIL_CLAVE_APP.replace(/\s/g, ''); // Google la muestra con espacios
  // Un salto de línea en la dirección permitiría agregar otros destinatarios
  if (!/^[^\s<>]+@[^\s<>]+$/.test(para)) throw new Error('Dirección de mail inválida');

  const mensaje = [
    `From: Town Estilo Urbano <${de}>`,
    `To: <${para}>`,
    `Subject: =?UTF-8?B?${base64(asunto)}?=`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64(html).replace(/.{76}/g, '$&\r\n'),
    '.',
  ].join('\r\n');

  // Cada comando se manda recién cuando el anterior respondió el código esperado
  const pasos = [
    [220, 'EHLO townestilourbano'],
    [250, `AUTH PLAIN ${base64(`\0${de}\0${clave}`)}`],
    [235, `MAIL FROM:<${de}>`],
    [250, `RCPT TO:<${para}>`],
    [250, 'DATA'],
    [354, mensaje],
    [250, 'QUIT'],
  ];

  await new Promise((resolve, reject) => {
    const socket = tls.connect({ host: 'smtp.gmail.com', port: 465, servername: 'smtp.gmail.com' });
    let recibido = '';
    let paso = 0;
    const cortar = err => { socket.destroy(); reject(err); };

    socket.setTimeout(8000, () => cortar(new Error('Gmail no respondió a tiempo')));
    socket.on('error', cortar);
    socket.on('close', () => reject(new Error('Gmail cerró la conexión')));
    socket.on('data', datos => {
      if (paso === pasos.length) return; // despedida del servidor
      recibido += datos;
      // La última línea de una respuesta lleva un espacio después del código ("250 OK")
      if (!/^\d{3} .*\r\n$/m.test(recibido)) return;
      const [esperado, comando] = pasos[paso];
      if (!recibido.startsWith(esperado)) return cortar(new Error(`Gmail respondió: ${recibido.trim()}`));
      recibido = '';
      socket.write(`${comando}\r\n`);
      if (++paso === pasos.length) { resolve(); socket.end(); }
    });
  });
}

module.exports = { enviarMail, configurado };
