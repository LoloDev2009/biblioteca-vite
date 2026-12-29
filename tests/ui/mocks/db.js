// Base en memoria que imita lo que hacen las funciones SQL de migration_12.
// Solo para probar la interfaz; la lógica SQL real ya se probó en Postgres.
import { fechaLocalISO, sumarDias } from '../../../src/lib/fechas.js'

export const hoy = fechaLocalISO()
export const llamadas = []
export const falla = { registrarSesion: null } // permite simular errores

export const perfiles = [
  { id: 'P1', nombre: 'Lolo' },
  { id: 'P2', nombre: 'Mamá' },
  { id: 'P3', nombre: 'Vacío' },
]
export const libros = [
  { id: 'B1', titulo: 'Dune', autor: 'Frank Herbert', paginas: 600, genero: 'Ciencia ficción', portada_url: null },
  { id: 'B2', titulo: 'Libro Sin Paginas', autor: 'Anónimo', paginas: null, genero: null, portada_url: null },
  { id: 'B3', titulo: 'Rayuela', autor: 'Cortázar', paginas: 500, genero: 'Novela', portada_url: null },
  { id: 'B4', titulo: 'Clásico Viejo', autor: 'Alguien', paginas: 300, genero: 'Novela', portada_url: null },
  { id: 'B5', titulo: 'Nunca Leído', autor: 'Nadie', paginas: 200, genero: 'Ensayo', portada_url: null },
].map((l) => ({ favorito: false, anio_publicacion: null, saga: null, idioma: null, estante: null, isbn: null, ...l }))
export let lecturas = []
export let sesiones = []
export let objetivos = []

export function reiniciar() {
  llamadas.length = 0
  falla.registrarSesion = null
  const L = (id, libro, perfil, extra) => ({
    id, libro_id: libro, perfil_id: perfil, estado: 'leyendo', fecha_inicio: null, fecha_fin: null,
    pagina_actual: null, formato: null, puntuacion: null, resena: null,
    libros: libros.find((b) => b.id === libro), ...extra,
  })
  lecturas = [
    L('L1', 'B1', 'P1', { fecha_inicio: sumarDias(hoy, -10), pagina_actual: 120 }),
    L('L2', 'B2', 'P1', { fecha_inicio: sumarDias(hoy, -3), pagina_actual: 10 }),
    L('L3', 'B3', 'P1', { estado: 'por_leer' }),
    L('L4', 'B4', 'P1', { estado: 'terminado' }), // lectura vieja, sin fecha
    L('L5', 'B3', 'P2', { fecha_inicio: sumarDias(hoy, -2), pagina_actual: 50 }),
  ]
  const S = (id, lectura, dias, min, pags, ini) => ({
    id, lectura_id: lectura, fecha: sumarDias(hoy, -dias), inicio_en: null, fin_en: null,
    pagina_inicial: ini, pagina_final: ini + pags, duracion_segundos: min * 60, paginas_leidas: pags,
    paginas_por_hora: Math.round((pags * 3600) / (min * 60) * 100) / 100, notas: dias === 2 ? 'Qué capítulo' : null,
    origen: 'manual', creado_en: new Date().toISOString(),
  })
  sesiones = [S('S1', 'L1', 1, 30, 20, 100), S('S2', 'L1', 2, 45, 30, 70), S('S3', 'L5', 1, 20, 10, 40)]
  objetivos = [{ id: 'O1', perfil_id: 'P1', minutos_diarios: 30, vigente_desde: sumarDias(hoy, -5) }]
}
reiniciar()

export function registro(nombre, args) {
  llamadas.push({ nombre, args })
}
