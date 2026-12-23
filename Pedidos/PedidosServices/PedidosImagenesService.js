'use strict';

const crypto = require('crypto');

function obtenerCredenciales() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new Error('Faltan CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY o CLOUDINARY_API_SECRET');
  }
  return { cloudName: CLOUDINARY_CLOUD_NAME, apiKey: CLOUDINARY_API_KEY, apiSecret: CLOUDINARY_API_SECRET };
}

function crearFirma(params, apiSecret) {
  const parametros = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(parametros + apiSecret).digest('hex');
}

async function enviarFormulario(endpoint, params, apiKey, apiSecret, file) {
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) {
    form.append(key, String(value));
  }
  form.append('api_key', apiKey);
  form.append('signature', crearFirma(params, apiSecret));
  if (file) {
    form.append('file', new Blob([file.buffer], { type: file.mimetype }), 'producto');
  }

  const response = await fetch(endpoint, { method: 'POST', body: form });
  const result = await response.json();
  if (!response.ok || (file && (!result.secure_url || !result.public_id))) {
    const err = new Error(result.error?.message || 'Cloudinary rechazó la operación de imagen');
    err.status = 502;
    throw err;
  }
  return result;
}

async function subirImagenProductoCloudinary(file) {
  const { cloudName, apiKey, apiSecret } = obtenerCredenciales();
  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    folder: 'wteu/productos',
    public_id: `producto-${crypto.randomUUID()}`,
    timestamp,
  };
  const result = await enviarFormulario(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    params,
    apiKey,
    apiSecret,
    file
  );
  return { url: result.secure_url, publicId: result.public_id };
}

async function eliminarImagenCloudinary(publicId) {
  const { cloudName, apiKey, apiSecret } = obtenerCredenciales();
  const params = {
    invalidate: 'true',
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
  };
  await enviarFormulario(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`,
    params,
    apiKey,
    apiSecret
  );
}

module.exports = {
  subirImagenProductoCloudinary,
  eliminarImagenCloudinary,
};
