import { db, hoy, libros, registro } from './db-acceso.js'
const clonar = (x) => JSON.parse(JSON.stringify(x))

export async function listarLecturasPorLibroConEstado() {
  const filas = db().lecturas.map(({ id, libro_id, perfil_id, estado }) => ({ id, libro_id, perfil_id, estado }))
  const leidos = {}
  const leyendo = {}
  for (const l of filas) {
    const destino = l.estado === 'terminado' ? leidos : l.estado === 'leyendo' ? leyendo : null
    if (!destino) continue
    ;(destino[l.libro_id] ??= []).push(l.perfil_id)
  }
  return { leidos, leyendo, filas }
}
export async function listarLecturasPorLibro() { return (await listarLecturasPorLibroConEstado()).leidos }
export async function listarLecturasDeLibro(libroId) { return clonar(db().lecturas.filter((l) => l.libro_id === libroId)) }
export async function marcarLeidoPor(libroId, perfilId) {
  registro('marcarLeidoPor', { libroId, perfilId })
  const L = db().lecturas
  const l = L.find((x) => x.libro_id === libroId && x.perfil_id === perfilId)
  if (!l) return void L.push({ id: `L${L.length + 1}`, libro_id: libroId, perfil_id: perfilId, estado: 'terminado', fecha_inicio: null, fecha_fin: null, pagina_actual: null, formato: null, puntuacion: null, resena: null, libros: libros.find((b) => b.id === libroId) })
  if (l.estado === 'terminado') return
  if (l.estado === 'leyendo') l.fecha_fin = hoy
  l.estado = 'terminado'
}
export async function quitarLecturaDe(libroId, perfilId) {
  registro('quitarLecturaDe', { libroId, perfilId })
  const L = db().lecturas
  const i = L.findIndex((x) => x.libro_id === libroId && x.perfil_id === perfilId)
  if (i >= 0) {
    const id = L[i].id
    L.splice(i, 1)
    const S = db().sesiones
    for (let j = S.length - 1; j >= 0; j--) if (S[j].lectura_id === id) S.splice(j, 1)
  }
}
export async function actualizarLectura(id, cambios) { registro('actualizarLectura', { id, ...cambios }); Object.assign(db().lecturas.find((l) => l.id === id), cambios) }
export async function obtenerEstadisticasPorPerfil() { return [] }
