// Utilidades de fechas para el Reading Tracker.
//
// Todo el módulo trabaja con "días de calendario" representados como texto
// 'YYYY-MM-DD' (el mismo formato de las columnas `date` de Postgres). Nunca
// se usa toISOString() para obtener el día: devuelve la fecha en UTC, y en
// Argentina (UTC-3) a partir de las 21 h ya daría el día siguiente, lo que
// movería sesiones de lectura de día y rompería las rachas.
//
// La aritmética de días se hace en UTC sobre fechas "puras" (sin hora), así
// que no le afectan los cambios de horario de verano de ningún país.

export const NOMBRES_MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
export const NOMBRES_MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
// Las semanas empiezan en lunes (como en Argentina).
export const NOMBRES_DIAS_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
export const NOMBRES_DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

const MS_DIA = 86400000
const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

function pad2(n) {
  return String(n).padStart(2, '0')
}

function aUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function deUTC(ms) {
  const dt = new Date(ms)
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}

// ¿Es un 'YYYY-MM-DD' real? (rechaza 2026-02-31, 2026-13-01, textos sueltos…)
export function esFechaISO(texto) {
  const m = RE_ISO.exec(typeof texto === 'string' ? texto : '')
  if (!m) return false
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

// El día de HOY (o de la fecha dada) según el reloj local del dispositivo.
export function fechaLocalISO(fecha = new Date()) {
  return `${String(fecha.getFullYear()).padStart(4, '0')}-${pad2(fecha.getMonth() + 1)}-${pad2(fecha.getDate())}`
}

export function sumarDias(iso, n) {
  return deUTC(aUTC(iso) + n * MS_DIA)
}

// Cantidad de días de `a` a `b` (positiva si b es posterior).
export function diffDias(a, b) {
  return Math.round((aUTC(b) - aUTC(a)) / MS_DIA)
}

export function anioDe(iso) {
  return Number(iso.slice(0, 4))
}

// Mes de 1 a 12.
export function mesDe(iso) {
  return Number(iso.slice(5, 7))
}

export function primerDiaDelMes(anio, mes) {
  return `${String(anio).padStart(4, '0')}-${pad2(mes)}-01`
}

export function ultimoDiaDelMes(anio, mes) {
  const dia = new Date(Date.UTC(anio, mes, 0)).getUTCDate()
  return `${String(anio).padStart(4, '0')}-${pad2(mes)}-${pad2(dia)}`
}

// 0 = lunes … 6 = domingo.
export function diaDeSemana(iso) {
  return (new Date(aUTC(iso)).getUTCDay() + 6) % 7
}

export function inicioDeSemana(iso) {
  return sumarDias(iso, -diaDeSemana(iso))
}

// Todos los días entre `desde` y `hasta`, ambos inclusive.
export function rangoDias(desde, hasta) {
  const total = diffDias(desde, hasta)
  if (total < 0) return []
  const dias = []
  for (let i = 0; i <= total; i++) dias.push(sumarDias(desde, i))
  return dias
}

export function estaEnRango(iso, desde, hasta) {
  if (desde && iso < desde) return false
  if (hasta && iso > hasta) return false
  return true
}

export function formatearFecha(iso) {
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(aUTC(iso))
  )
}

export function formatearFechaLarga(iso) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(aUTC(iso)))
}

// 'HH:MM' en la hora local del dispositivo, a partir de un timestamp ISO.
export function formatearHora(timestamp) {
  if (!timestamp) return ''
  const dt = new Date(timestamp)
  if (Number.isNaN(dt.getTime())) return ''
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`
}
