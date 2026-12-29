import { supabase } from './supabase'
import { listarPerfiles } from './perfiles'
import { traerTodo } from './paginar.js'
import { fechaLocalISO } from './fechas.js'

// Una fila de `lecturas` tiene un `estado`: 'por_leer', 'leyendo' o 'terminado'
// (ver migration_12.sql). "Leído" = estado 'terminado'. Todo lo que cuenta,
// filtra o muestra libros LEÍDOS tiene que mirar el estado: una lectura en curso
// o agendada NO es un libro leído.

// Todas las lecturas del libro (de cualquier estado) con el total de páginas
// del libro, para poder mostrar el progreso de las que están en curso.
export async function listarLecturasDeLibro(libroId) {
  const { data, error } = await supabase.from('lecturas').select('*, libros(paginas)').eq('libro_id', libroId)
  if (error) throw error
  return data
}

// Estado de lectura de todos los libros en UNA consulta (evita N+1):
//   leidos:  libro_id -> [perfil_id, ...] de quienes lo TERMINARON
//   leyendo: libro_id -> [perfil_id, ...] de quienes lo están leyendo ahora
//   filas:   las lecturas tal cual ({ id, libro_id, perfil_id, estado })
// Se pagina porque Supabase corta en 1000 filas y con varios perfiles se puede pasar.
export async function listarLecturasPorLibroConEstado() {
  const filas = await traerTodo(() => supabase.from('lecturas').select('id, libro_id, perfil_id, estado').order('id'))
  const leidos = {}
  const leyendo = {}
  for (const l of filas) {
    const destino = l.estado === 'terminado' ? leidos : l.estado === 'leyendo' ? leyendo : null
    if (!destino) continue
    if (!destino[l.libro_id]) destino[l.libro_id] = []
    destino[l.libro_id].push(l.perfil_id)
  }
  return { leidos, leyendo, filas }
}

// Mapa libro_id -> [perfil_id, ...] de quienes lo leyeron (terminado), para el
// filtro "leído por" del catálogo y para saber cuántos/qué perfiles leyeron
// cada libro sin hacer una consulta por libro.
export async function listarLecturasPorLibro() {
  return (await listarLecturasPorLibroConEstado()).leidos
}

// Marca el libro como leído por ese perfil.
//   - Sin lectura previa: la crea como terminada (sin fecha: no se inventa una).
//   - Si estaba "leyendo": la termina, con fecha de fin de hoy y el progreso al 100 %
//     si se conoce el total de páginas. Se conservan sus sesiones.
//   - Si estaba "por leer": pasa a terminada, sin fecha.
//   - Si ya estaba terminada: no hace nada.
export async function marcarLeidoPor(libroId, perfilId) {
  const { data: existente, error: errorBusqueda } = await supabase
    .from('lecturas')
    .select('id, estado, libros(paginas)')
    .eq('libro_id', libroId)
    .eq('perfil_id', perfilId)
    .maybeSingle()
  if (errorBusqueda) throw errorBusqueda

  if (!existente) {
    const { error } = await supabase.from('lecturas').insert({ libro_id: libroId, perfil_id: perfilId, estado: 'terminado' })
    if (error && error.code !== '23505') throw error // 23505 = otra pestaña la creó justo antes: ya está marcado
    return
  }
  if (existente.estado === 'terminado') return

  const cambios = { estado: 'terminado' }
  if (existente.estado === 'leyendo') {
    cambios.fecha_fin = fechaLocalISO()
    if (existente.libros?.paginas) cambios.pagina_actual = existente.libros.paginas
  }
  const { error } = await supabase.from('lecturas').update(cambios).eq('id', existente.id)
  if (error) throw error
}

// Borra la lectura Y todas sus sesiones (cascada). Quien llame debería avisar
// antes cuántas sesiones se pierden (ver contarSesionesDeLectura en seguimiento.js).
export async function quitarLecturaDe(libroId, perfilId) {
  const { error } = await supabase.from('lecturas').delete().eq('libro_id', libroId).eq('perfil_id', perfilId)
  if (error) throw error
}

export async function actualizarLectura(lecturaId, cambios) {
  const { error } = await supabase.from('lecturas').update(cambios).eq('id', lecturaId)
  if (error) throw error
}

// Libros leídos (terminados), páginas leídas y puntuación promedio, por cada integrante.
export async function obtenerEstadisticasPorPerfil() {
  const perfiles = await listarPerfiles()
  const lecturas = await traerTodo(() =>
    supabase.from('lecturas').select('perfil_id, puntuacion, libros(paginas)').eq('estado', 'terminado').order('id')
  )

  return perfiles.map((perfil) => {
    const propias = lecturas.filter((l) => l.perfil_id === perfil.id)
    const paginasLeidas = propias.reduce((acc, l) => acc + (l.libros?.paginas || 0), 0)
    const puntuados = propias.filter((l) => l.puntuacion != null)
    const promedioPuntuacion = puntuados.length
      ? puntuados.reduce((acc, l) => acc + Number(l.puntuacion), 0) / puntuados.length
      : null
    return { perfil, librosLeidos: propias.length, paginasLeidas, promedioPuntuacion }
  })
}
