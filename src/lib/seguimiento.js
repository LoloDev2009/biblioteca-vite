// Acceso a datos del Reading Tracker (Supabase). Mismo estilo que lib/lecturas.js:
// cada función es async y lanza el error de Supabase si algo falla; quien
// llama lo atrapa, lo loguea con console.error() y muestra un mensaje amigable.
//
// Las tablas y funciones SQL que usa están en migration_12.sql.
// Importante: las fechas (`fecha`, `fecha_inicio`, `fecha_fin`…) llegan como
// 'YYYY-MM-DD' calculadas con la fecha LOCAL del dispositivo (ver fechas.js);
// nunca se deja que el servidor use su propio "hoy" (sería la fecha en UTC).

import { supabase } from './supabase'
import { traerTodo } from './paginar.js'

const COLUMNAS_LIBRO = 'id, titulo, autor, portada_url, paginas, genero'
const SELECT_LECTURA = `*, libros(${COLUMNAS_LIBRO})`
const COLUMNAS_SESION =
  'id, lectura_id, fecha, inicio_en, fin_en, pagina_inicial, pagina_final, duracion_segundos, paginas_leidas, paginas_por_hora, notas, origen, creado_en'

// ---------------------------------------------------------------------------
// Lecturas
// ---------------------------------------------------------------------------

// Todas las lecturas de un perfil (por leer, leyendo y terminadas) con los
// datos del libro. Nunca mezcla perfiles: siempre filtra por perfil_id.
export function listarLecturasDePerfil(perfilId) {
  return traerTodo(() => supabase.from('lecturas').select(SELECT_LECTURA).eq('perfil_id', perfilId).order('id'))
}

export async function obtenerLectura(lecturaId) {
  const { data, error } = await supabase.from('lecturas').select(SELECT_LECTURA).eq('id', lecturaId).maybeSingle()
  if (error) throw error
  return data // null si no existe (o si es de otro usuario: la RLS no la deja ver)
}

// Empieza (estado 'leyendo') o agenda (estado 'por_leer') la lectura de un libro
// para un perfil. Es idempotente; si el libro ya está terminado para ese perfil
// falla con código 23505 (para volver a abrirlo está reabrirLectura).
export async function iniciarLectura({ libroId, perfilId, estado = 'leyendo', fechaInicio = null, formato = null }) {
  const { data, error } = await supabase.rpc('iniciar_lectura', {
    p_libro_id: libroId,
    p_perfil_id: perfilId,
    p_estado: estado,
    p_fecha_inicio: fechaInicio,
    p_formato: formato,
  })
  if (error) throw error
  return data
}

export async function actualizarProgreso(lecturaId, paginaActual) {
  const { error } = await supabase.from('lecturas').update({ pagina_actual: paginaActual }).eq('id', lecturaId)
  if (error) throw error
}

// Marca la lectura como terminada. Puntuación y reseña se guardan en la MISMA
// fila (lecturas.puntuacion / lecturas.resena) que ya edita la ficha del libro,
// así que el catálogo queda sincronizado sin copiar nada.
export async function terminarLectura(lecturaId, { fechaFin, paginaActual = null, puntuacion = null, resena = null }) {
  const cambios = { estado: 'terminado', fecha_fin: fechaFin, puntuacion, resena }
  if (paginaActual != null) cambios.pagina_actual = paginaActual
  const { error } = await supabase.from('lecturas').update(cambios).eq('id', lecturaId)
  if (error) throw error
}

// Vuelve a abrir una lectura terminada. Conserva puntuación, reseña y sesiones.
export async function reabrirLectura(lecturaId) {
  const { error } = await supabase.from('lecturas').update({ estado: 'leyendo', fecha_fin: null }).eq('id', lecturaId)
  if (error) throw error
}

// Una lectura en curso pasa a "por leer" (conserva progreso y sesiones).
export async function pasarAPorLeer(lecturaId) {
  const { error } = await supabase.from('lecturas').update({ estado: 'por_leer', fecha_fin: null }).eq('id', lecturaId)
  if (error) throw error
}

export async function actualizarFechasLectura(lecturaId, { fechaInicio, fechaFin }) {
  const { error } = await supabase
    .from('lecturas')
    .update({ fecha_inicio: fechaInicio, fecha_fin: fechaFin })
    .eq('id', lecturaId)
  if (error) throw error
}

export async function actualizarFormato(lecturaId, formato) {
  const { error } = await supabase.from('lecturas').update({ formato: formato || null }).eq('id', lecturaId)
  if (error) throw error
}

export async function eliminarLectura(lecturaId) {
  const { error } = await supabase.from('lecturas').delete().eq('id', lecturaId)
  if (error) throw error
}

// Cuántas sesiones se perderían al borrar esta lectura (para avisar antes).
export async function contarSesionesDeLectura(lecturaId) {
  const { count, error } = await supabase
    .from('sesiones_lectura')
    .select('id', { count: 'exact', head: true })
    .eq('lectura_id', lecturaId)
  if (error) throw error
  return count ?? 0
}

// El total de páginas vive SOLO en libros.paginas (no se copia a la lectura).
// Solo se completa si está vacío: nunca pisa un dato que ya cargaste.
// Devuelve true si efectivamente lo guardó.
export async function guardarPaginasTotales(libroId, paginas) {
  const { data, error } = await supabase.from('libros').update({ paginas }).eq('id', libroId).is('paginas', null).select('id')
  if (error) throw error
  return (data?.length ?? 0) > 0
}

// ---------------------------------------------------------------------------
// Sesiones
// ---------------------------------------------------------------------------

// TODAS las sesiones de un perfil. Se pagina (ver paginar.js): sin eso, pasadas
// las 1000 sesiones las estadísticas quedarían incompletas sin avisar.
export function listarSesionesDePerfil(perfilId) {
  return traerTodo(() =>
    supabase
      .from('sesiones_lectura')
      .select(`${COLUMNAS_SESION}, lecturas!inner(perfil_id)`)
      .eq('lecturas.perfil_id', perfilId)
      .order('fecha', { ascending: false })
      .order('creado_en', { ascending: false })
      .order('id')
  )
}

export function listarSesionesDeLectura(lecturaId) {
  return traerTodo(() =>
    supabase
      .from('sesiones_lectura')
      .select(COLUMNAS_SESION)
      .eq('lectura_id', lecturaId)
      .order('fecha', { ascending: false })
      .order('creado_en', { ascending: false })
      .order('id')
  )
}

// Guarda la sesión Y actualiza la lectura (progreso, estado, fecha de inicio)
// en una sola transacción de la base: nunca queda una sin la otra.
export async function registrarSesion({
  lecturaId,
  fecha,
  paginaInicial,
  paginaFinal,
  duracionSegundos,
  inicioEn = null,
  finEn = null,
  notas = null,
  origen = 'manual',
}) {
  const { data, error } = await supabase.rpc('registrar_sesion_lectura', {
    p_lectura_id: lecturaId,
    p_fecha: fecha,
    p_pagina_inicial: paginaInicial,
    p_pagina_final: paginaFinal,
    p_duracion_segundos: duracionSegundos,
    p_inicio_en: inicioEn,
    p_fin_en: finEn,
    p_notas: notas,
    p_origen: origen,
  })
  if (error) throw error
  return data
}

export async function editarNotasSesion(sesionId, notas) {
  const { error } = await supabase.from('sesiones_lectura').update({ notas: notas?.trim() || null }).eq('id', sesionId)
  if (error) throw error
}

// Borrar una sesión NO recalcula la página actual de la lectura (el progreso
// puede haberse cargado a mano): se ajusta desde "Actualizar progreso".
export async function eliminarSesion(sesionId) {
  const { error } = await supabase.from('sesiones_lectura').delete().eq('id', sesionId)
  if (error) throw error
}

// ---------------------------------------------------------------------------
// Objetivo diario (historial por perfil)
// ---------------------------------------------------------------------------

export async function obtenerObjetivos(perfilId) {
  const { data, error } = await supabase
    .from('objetivos_lectura')
    .select('id, perfil_id, minutos_diarios, vigente_desde')
    .eq('perfil_id', perfilId)
    .order('vigente_desde')
  if (error) throw error
  return data
}

// Fija el objetivo a partir de `vigenteDesde` (hoy, normalmente). Si ya había
// uno para ese mismo día, lo reemplaza; los días anteriores no cambian.
export async function guardarObjetivo(perfilId, minutosDiarios, vigenteDesde) {
  const { data, error } = await supabase
    .from('objetivos_lectura')
    .upsert(
      { perfil_id: perfilId, minutos_diarios: minutosDiarios, vigente_desde: vigenteDesde },
      { onConflict: 'perfil_id,vigente_desde' }
    )
    .select()
    .single()
  if (error) throw error
  return data
}
