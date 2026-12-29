import { db, libros, falla, registro } from './db-acceso.js'

const clonar = (x) => JSON.parse(JSON.stringify(x))
const espera = () => new Promise((r) => setTimeout(r, 0))

export async function listarLecturasDePerfil(perfilId) {
  registro('listarLecturasDePerfil', { perfilId })
  await espera()
  return clonar(db().lecturas.filter((l) => l.perfil_id === perfilId))
}
export async function obtenerLectura(id) {
  registro('obtenerLectura', { id })
  await espera()
  return clonar(db().lecturas.find((l) => l.id === id) ?? null)
}
export async function listarSesionesDePerfil(perfilId) {
  registro('listarSesionesDePerfil', { perfilId })
  await espera()
  const ids = new Set(db().lecturas.filter((l) => l.perfil_id === perfilId).map((l) => l.id))
  return clonar(db().sesiones.filter((s) => ids.has(s.lectura_id)))
}
export async function listarSesionesDeLectura(lecturaId) {
  registro('listarSesionesDeLectura', { lecturaId })
  await espera()
  return clonar(db().sesiones.filter((s) => s.lectura_id === lecturaId))
}
export async function obtenerObjetivos(perfilId) {
  registro('obtenerObjetivos', { perfilId })
  await espera()
  return clonar(db().objetivos.filter((o) => o.perfil_id === perfilId))
}
export async function guardarObjetivo(perfilId, minutos, desde) {
  registro('guardarObjetivo', { perfilId, minutos, desde })
  await espera()
  const o = db().objetivos
  const i = o.findIndex((x) => x.perfil_id === perfilId && x.vigente_desde === desde)
  if (i >= 0) o[i].minutos_diarios = minutos
  else o.push({ id: `O${o.length + 1}`, perfil_id: perfilId, minutos_diarios: minutos, vigente_desde: desde })
}
export async function iniciarLectura(args) {
  registro('iniciarLectura', args)
  await espera()
  const L = db().lecturas
  let l = L.find((x) => x.libro_id === args.libroId && x.perfil_id === args.perfilId)
  if (l?.estado === 'terminado') throw Object.assign(new Error('Este libro ya está terminado para este perfil.'), { code: '23505' })
  if (!l) {
    l = { id: `L${L.length + 1}`, libro_id: args.libroId, perfil_id: args.perfilId, estado: args.estado, fecha_inicio: args.estado === 'leyendo' ? args.fechaInicio : null,
      fecha_fin: null, pagina_actual: args.estado === 'leyendo' ? 0 : null, formato: args.formato, puntuacion: null, resena: null, libros: libros.find((b) => b.id === args.libroId) }
    L.push(l)
  } else if (l.estado === 'por_leer' && args.estado === 'leyendo') {
    Object.assign(l, { estado: 'leyendo', fecha_inicio: args.fechaInicio, pagina_actual: l.pagina_actual ?? 0 })
  }
  return clonar(l)
}
export async function registrarSesion(args) {
  registro('registrarSesion', args)
  await espera()
  if (falla.registrarSesion) throw falla.registrarSesion
  const l = db().lecturas.find((x) => x.id === args.lecturaId)
  if (!l) throw Object.assign(new Error('Lectura no encontrada'), { code: 'P0002' })
  const s = { id: `S${db().sesiones.length + 1}`, lectura_id: l.id, fecha: args.fecha, inicio_en: args.inicioEn, fin_en: args.finEn, pagina_inicial: args.paginaInicial,
    pagina_final: args.paginaFinal, duracion_segundos: args.duracionSegundos, paginas_leidas: args.paginaFinal - args.paginaInicial,
    paginas_por_hora: Math.round(((args.paginaFinal - args.paginaInicial) * 3600) / args.duracionSegundos * 100) / 100, notas: args.notas, origen: args.origen, creado_en: new Date().toISOString() }
  db().sesiones.push(s)
  l.pagina_actual = Math.max(l.pagina_actual ?? 0, args.paginaFinal)
  if (l.estado === 'por_leer') l.estado = 'leyendo'
  return clonar(s)
}
export async function guardarPaginasTotales(libroId, paginas) {
  registro('guardarPaginasTotales', { libroId, paginas })
  const b = libros.find((x) => x.id === libroId)
  if (b.paginas != null) return false
  b.paginas = paginas
  return true
}
export async function actualizarProgreso(id, pagina) {
  registro('actualizarProgreso', { id, pagina })
  db().lecturas.find((x) => x.id === id).pagina_actual = pagina
}
export async function terminarLectura(id, args) {
  registro('terminarLectura', { id, ...args })
  const l = db().lecturas.find((x) => x.id === id)
  Object.assign(l, { estado: 'terminado', fecha_fin: args.fechaFin, puntuacion: args.puntuacion, resena: args.resena })
  if (args.paginaActual != null) l.pagina_actual = args.paginaActual
}
export async function reabrirLectura(id) {
  registro('reabrirLectura', { id })
  Object.assign(db().lecturas.find((x) => x.id === id), { estado: 'leyendo', fecha_fin: null })
}
export async function pasarAPorLeer(id) { registro('pasarAPorLeer', { id }); db().lecturas.find((x) => x.id === id).estado = 'por_leer' }
export async function actualizarFechasLectura(id, f) { registro('actualizarFechasLectura', { id, ...f }); Object.assign(db().lecturas.find((x) => x.id === id), { fecha_inicio: f.fechaInicio, fecha_fin: f.fechaFin }) }
export async function actualizarFormato(id, f) { registro('actualizarFormato', { id, f }); db().lecturas.find((x) => x.id === id).formato = f || null }
export async function eliminarLectura(id) { registro('eliminarLectura', { id }); const L = db().lecturas; L.splice(L.findIndex((x) => x.id === id), 1) }
export async function contarSesionesDeLectura(id) { return db().sesiones.filter((s) => s.lectura_id === id).length }
export async function editarNotasSesion(id, notas) { registro('editarNotasSesion', { id, notas }); db().sesiones.find((s) => s.id === id).notas = notas }
export async function eliminarSesion(id) { registro('eliminarSesion', { id }); const S = db().sesiones; S.splice(S.findIndex((s) => s.id === id), 1) }
