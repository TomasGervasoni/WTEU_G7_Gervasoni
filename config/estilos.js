'use strict';

// Genera las hojas de estilo de Tailwind (imagenes/app/town*.css) con `npm run css`.
// Correrlo al usar una clase nueva en una Page o un Component: GitHub avisa si falta.
// npx baja las herramientas a una carpeta temporal, así no son dependencias del proyecto.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const RAIZ = path.join(__dirname, '..');
const deNpx = createRequire(process.env.PATH.split(path.delimiter).find(p => /_npx/.test(p)) + path.sep);
const tailwind = deNpx('tailwindcss');
const postcss = createRequire(deNpx.resolve('tailwindcss'))('postcss');

const GENERAL = {
  colors: {
    "surface-container-lowest": "#ffffff",
    "background": "#f7f9fb",
    "primary": "#000000",
    "on-surface-variant": "#45464c",
    "surface-variant": "#e0e3e5",
    "on-primary": "#ffffff",
    "surface-container": "#eceef0",
    "outline-variant": "#c6c6cc",
    "error": "#ba1a1a",
    "error-container": "#ffdad6",
    "on-error-container": "#93000a",
    "secondary": "#006e2f",
    "surface-tint": "#595e6d",
    "inverse-primary": "#c2c6d7",
    "secondary-fixed-dim": "#4ae176",
    "inverse-on-surface": "#eff1f3",
    "on-primary-fixed": "#161b28",
    "on-surface": "#191c1e",
    "primary-container": "#161b28",
    "on-primary-fixed-variant": "#424654",
    "outline": "#76777c",
    "surface-container-high": "#e6e8ea",
    "primary-fixed": "#dee2f3",
    "inverse-surface": "#2d3133",
    "on-secondary-fixed-variant": "#005321",
    "on-tertiary-fixed": "#0b1c30",
    "surface-container-highest": "#e0e3e5",
    "on-tertiary": "#ffffff",
    "surface-dim": "#d8dadc",
    "secondary-fixed": "#6bff8f",
    "on-error": "#ffffff",
    "on-secondary": "#ffffff",
    "surface-bright": "#f7f9fb",
    "on-tertiary-fixed-variant": "#38485d",
    "secondary-container": "#6bff8f",
    "surface-container-low": "#f2f4f6",
    "on-secondary-fixed": "#002109",
    "on-tertiary-container": "#75859d",
    "primary-fixed-dim": "#c2c6d7",
    "tertiary-container": "#0b1c30",
    "surface": "#f7f9fb",
    "on-secondary-container": "#007432",
    "tertiary": "#000000",
    "on-background": "#191c1e",
    "tertiary-fixed": "#d3e4fe",
    "tertiary-fixed-dim": "#b7c8e1",
    "on-primary-container": "#7f8393",
  },
  fontFamily: {
    "label-sm": ["JetBrains Mono"],
    "body-md": ["Inter"],
    "headline-md": ["Hanken Grotesk"],
    "headline-lg": ["Hanken Grotesk"],
    "display-lg": ["Hanken Grotesk"],
    "body-lg": ["Inter"],
    "headline-lg-mobile": ["Hanken Grotesk"],
  },
  borderRadius: {
    "DEFAULT": "0.125rem",
    "lg": "0.25rem",
    "xl": "0.5rem",
    "full": "0.75rem",
  },
  spacing: {
    "section-gap": "80px",
    "container-max": "1280px",
    "margin-mobile": "16px",
    "margin-desktop": "40px",
    "gutter": "24px",
    "base": "4px",
  },
  fontSize: {
    "label-sm": ["12px", {"lineHeight": "1.0", "letterSpacing": "0.05em", "fontWeight": "500"}],
    "headline-md": ["24px", {"lineHeight": "1.3", "fontWeight": "600"}],
    "body-md": ["16px", {"lineHeight": "1.6", "fontWeight": "400"}],
    "display-lg": ["48px", {"lineHeight": "1.1", "letterSpacing": "-0.02em", "fontWeight": "800"}],
    "headline-lg": ["32px", {"lineHeight": "1.2", "fontWeight": "700"}],
    "body-lg": ["18px", {"lineHeight": "1.6", "fontWeight": "400"}],
    "headline-lg-mobile": ["28px", {"lineHeight": "1.2", "fontWeight": "700"}],
  },
};

// Ingresar y recuperar contraseña usan otro negro y bordes más redondos
const INGRESO = {
  colors: {
    "secondary-fixed-dim": "#4ae176",
    "on-tertiary-fixed-variant": "#38485d",
    "secondary-container": "#6bff8f",
    "on-background": "#191c1e",
    "inverse-primary": "#c2c6d7",
    "tertiary-container": "#0b1c30",
    "on-secondary-fixed": "#002109",
    "outline-variant": "#c6c6cc",
    "on-tertiary": "#ffffff",
    "on-tertiary-fixed": "#0b1c30",
    "surface-dim": "#d8dadc",
    "surface": "#f7f9fb",
    "error": "#ba1a1a",
    "secondary": "#006e2f",
    "primary-fixed": "#dee2f3",
    "on-secondary": "#ffffff",
    "tertiary-fixed": "#d3e4fe",
    "primary-container": "#161b28",
    "outline": "#76777c",
    "surface-container-high": "#e6e8ea",
    "on-secondary-fixed-variant": "#005321",
    "on-primary": "#ffffff",
    "inverse-on-surface": "#eff1f3",
    "on-tertiary-container": "#75859d",
    "primary": "#0f1420",
    "on-surface": "#191c1e",
    "on-surface-variant": "#45464c",
    "surface-container-lowest": "#ffffff",
    "surface-bright": "#f7f9fb",
    "surface-tint": "#595e6d",
    "surface-variant": "#e0e3e5",
    "secondary-fixed": "#6bff8f",
    "on-error-container": "#93000a",
    "surface-container-highest": "#e0e3e5",
    "tertiary-fixed-dim": "#b7c8e1",
    "primary-fixed-dim": "#c2c6d7",
    "on-primary-container": "#7f8393",
    "on-primary-fixed-variant": "#424654",
    "surface-container-low": "#f2f4f6",
    "on-secondary-container": "#007432",
    "background": "#f7f9fb",
    "on-primary-fixed": "#161b28",
    "error-container": "#ffdad6",
    "on-error": "#ffffff",
    "surface-container": "#eceef0",
    "tertiary": "#000000",
    "inverse-surface": "#2d3133",
  },
  borderRadius: {
    "DEFAULT": "0.125rem",
    "lg": "0.25rem",
    "xl": "0.5rem",
    "full": "0.75rem",
  },
  spacing: {
    "section-gap": "80px",
    "container-max": "1280px",
    "base": "4px",
    "gutter": "24px",
    "margin-desktop": "40px",
    "margin-mobile": "16px",
  },
  fontFamily: {
    "headline-lg": ["Hanken Grotesk"],
    "display-lg": ["Hanken Grotesk"],
    "body-lg": ["Inter"],
    "headline-lg-mobile": ["Hanken Grotesk"],
    "label-sm": ["JetBrains Mono"],
    "headline-md": ["Hanken Grotesk"],
    "body-md": ["Inter"],
  },
  fontSize: {
    "headline-lg": ["32px", {"lineHeight": "1.2", "fontWeight": "700"}],
    "display-lg": ["48px", {"lineHeight": "1.1", "letterSpacing": "-0.02em", "fontWeight": "800"}],
    "body-lg": ["18px", {"lineHeight": "1.6", "fontWeight": "400"}],
    "headline-lg-mobile": ["28px", {"lineHeight": "1.2", "fontWeight": "700"}],
    "label-sm": ["12px", {"lineHeight": "1.0", "letterSpacing": "0.05em", "fontWeight": "500"}],
    "headline-md": ["24px", {"lineHeight": "1.3", "fontWeight": "600"}],
    "body-md": ["16px", {"lineHeight": "1.6", "fontWeight": "400"}],
  },
};

const LOGIN = '{SeguridadLogin,SeguridadRecuperar}';
const COMUNES = ['*/*Components/*.js', '*/*Pages/*.js', 'config/config.js'];

async function generar(archivo, extend, paginas) {
  const { css } = await postcss([tailwind({
    darkMode: 'class',
    content: [...COMUNES, ...paginas].map(p => path.posix.join(RAIZ.replaceAll('\\', '/'), p)),
    theme: { extend },
    plugins: [deNpx('@tailwindcss/forms'), deNpx('@tailwindcss/container-queries')],
  })]).process('@tailwind base;@tailwind components;@tailwind utilities;', { from: undefined });
  fs.writeFileSync(path.join(RAIZ, 'imagenes', 'app', archivo), css);
}

generar('town.css', GENERAL, ['*/*Pages/*.html'])
  .then(() => generar('town-ingreso.css', INGRESO, [`Seguridad/SeguridadPages/${LOGIN}.html`]));
