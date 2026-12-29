// Genera los íconos de la PWA (public/*.png y favicon) a partir de UN dibujo vectorial.
// Para cambiar el ícono: editá el dibujo (LIBRO) o los colores y volvé a correrlo:
//   npm install --no-save sharp && node scripts/generar-iconos.mjs
// Los PNG generados se guardan en el repo, así que `npm run build` NO necesita sharp.
import sharp from 'sharp'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const publico = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public')
fs.mkdirSync(publico, { recursive: true })

const FONDO = '#2f5d62' // --petroleo de index.css
const PAPEL = '#fbf8f2' // --crema
const CINTA = '#9c7c52' // --madera

// Un libro abierto con una cinta marcapáginas, dibujado en un lienzo de 512 × 512.
const LIBRO = `
  <path d="M250 172 C214 150 150 140 100 152 L100 352 C150 340 214 350 250 374 Z" fill="${PAPEL}"/>
  <path d="M262 172 C298 150 362 140 412 152 L412 352 C362 340 298 350 262 374 Z" fill="${PAPEL}"/>
  <path d="M128 196 C158 190 200 194 232 208 M128 232 C158 226 200 230 232 244 M128 268 C158 262 200 266 232 280" stroke="${FONDO}" stroke-opacity="0.28" stroke-width="7" stroke-linecap="round" fill="none"/>
  <path d="M280 208 C312 194 354 190 384 196 M280 244 C312 230 354 226 384 232 M280 280 C312 266 354 262 384 268" stroke="${FONDO}" stroke-opacity="0.28" stroke-width="7" stroke-linecap="round" fill="none"/>
  <path d="M340 146 L340 236 L358 218 L376 236 L376 150 Z" fill="${CINTA}"/>`

// escala > 1 achica el dibujo hacia el centro (para la zona segura del ícono "maskable").
const svg = ({ redondeado = false, escala = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" ${redondeado ? 'rx="104"' : ''} fill="${FONDO}"/>
  <g transform="translate(256 256) scale(${1 / escala}) translate(-256 -256)">${LIBRO}</g>
</svg>`

fs.writeFileSync(path.join(publico, 'favicon.svg'), svg({ redondeado: true }))

const png = (nombre, tamano, opciones) =>
  sharp(Buffer.from(svg(opciones)), { density: 384 }).resize(tamano, tamano).flatten({ background: FONDO }).png({ compressionLevel: 9 }).toFile(path.join(publico, nombre))

await png('icon-192.png', 192)
await png('icon-512.png', 512)
await png('icon-maskable-512.png', 512, { escala: 1.12 }) // contenido dentro de la zona segura
await png('apple-touch-icon.png', 180) // iOS: cuadrado y sin transparencia (el sistema redondea las esquinas)
console.log('Íconos generados en', publico)
