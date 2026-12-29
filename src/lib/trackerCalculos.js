// Cálculos del Reading Tracker: progreso, rachas, objetivo diario, métricas
// por período y calendario anual.
//
// Son funciones PURAS (no tocan Supabase ni el DOM): reciben las filas tal
// como las devuelve la base y devuelven números/estructuras listas para
// mostrar. Por eso se pueden probar con `node --test` (ver tests/).
//
// Formas de datos que esperan:
//   sesion:   { id, lectura_id, fecha:'YYYY-MM-DD', duracion_segundos,
//               paginas_leidas, pagina_inicial, pagina_final, ... }
//   lectura:  { id, estado, fecha_inicio, fecha_fin, pagina_actual,
//               puntuacion, libros: { titulo, paginas, genero, ... } }
//   objetivo: { minutos_diarios, vigente_desde:'YYYY-MM-DD' }
//
// Definiciones de cada indicador: docs/reading-tracker/02-diseno-tecnico.md §4.

import {
  anioDe,
  diaDeSemana,
  diffDias,
  estaEnRango,
  inicioDeSemana,
  mesDe,
  primerDiaDelMes,
  sumarDias,
  ultimoDiaDelMes,
  rangoDias,
} from './fechas.js'

// ---------------------------------------------------------------------------
// Progreso y sesiones
// ---------------------------------------------------------------------------

// Porcentaje entero 0–100, o null si no se conoce el total de páginas.
// Se redondea hacia ABAJO: un libro al 99,6 % no debe mostrar "100 %" si
// todavía no se terminó. Solo llega a 100 cuando página actual >= total.
export function calcularProgreso(paginaActual, paginasTotales) {
  if (paginasTotales == null || !(paginasTotales > 0)) return null
  const pagina = Math.max(0, Number(paginaActual) || 0)
  if (pagina >= paginasTotales) return 100
  return Math.floor((pagina / paginasTotales) * 100)
}

export function paginasDeSesion(sesion) {
  if (sesion.paginas_leidas != null) return sesion.paginas_leidas
  return Math.max(0, (sesion.pagina_final ?? 0) - (sesion.pagina_inicial ?? 0))
}

// Páginas por hora. null si la duración no es válida.
export function velocidadPaginasPorHora(paginas, segundos) {
  if (!(segundos > 0)) return null
  return (paginas * 3600) / segundos
}

export function sumarSesiones(sesiones) {
  let paginas = 0
  let segundos = 0
  for (const s of sesiones) {
    paginas += paginasDeSesion(s)
    segundos += s.duracion_segundos || 0
  }
  return { paginas, segundos, cantidad: sesiones.length }
}

// { 'YYYY-MM-DD': { segundos, paginas, sesiones } }
export function agruparPorDia(sesiones) {
  const mapa = {}
  for (const s of sesiones) {
    const dia = mapa[s.fecha] ?? (mapa[s.fecha] = { segundos: 0, paginas: 0, sesiones: 0 })
    dia.segundos += s.duracion_segundos || 0
    dia.paginas += paginasDeSesion(s)
    dia.sesiones += 1
  }
  return mapa
}

// { [lectura_id]: { segundos, paginas, sesiones, ultima } } para las tarjetas.
export function estadisticasPorLectura(sesiones) {
  const mapa = {}
  for (const s of sesiones) {
    const e = mapa[s.lectura_id] ?? (mapa[s.lectura_id] = { segundos: 0, paginas: 0, sesiones: 0, ultima: null })
    e.segundos += s.duracion_segundos || 0
    e.paginas += paginasDeSesion(s)
    e.sesiones += 1
    if (!e.ultima || s.fecha > e.ultima) e.ultima = s.fecha
  }
  return mapa
}

// Estimación simple de cuánto falta para terminar, según la velocidad media.
// Devuelve segundos, o null si falta algún dato.
export function segundosRestantesEstimados(paginaActual, paginasTotales, paginasPorHora) {
  if (paginasTotales == null || !(paginasPorHora > 0)) return null
  const faltan = paginasTotales - (paginaActual || 0)
  if (faltan <= 0) return 0
  return (faltan / paginasPorHora) * 3600
}

// ---------------------------------------------------------------------------
// Rachas
// ---------------------------------------------------------------------------

// `fechas`: días con actividad (o con objetivo cumplido). Devuelve la racha
// actual y la más larga de todo el historial.
//
// La racha ACTUAL cuenta hacia atrás desde hoy; si hoy todavía no hay
// actividad, empieza desde ayer: la racha no se corta hasta que termina el día.
export function calcularRachas(fechas, hoy) {
  const set = fechas instanceof Set ? fechas : new Set(fechas)
  if (set.size === 0) return { actual: 0, record: 0 }

  const orden = [...set].sort()
  let record = 1
  let corrida = 1
  for (let i = 1; i < orden.length; i++) {
    corrida = diffDias(orden[i - 1], orden[i]) === 1 ? corrida + 1 : 1
    if (corrida > record) record = corrida
  }

  let cursor = set.has(hoy) ? hoy : sumarDias(hoy, -1)
  let actual = 0
  while (set.has(cursor)) {
    actual += 1
    cursor = sumarDias(cursor, -1)
  }
  return { actual, record: Math.max(record, actual) }
}

// ---------------------------------------------------------------------------
// Objetivo diario (en minutos)
// ---------------------------------------------------------------------------

// El objetivo de un día es el de la fila con `vigente_desde` más reciente
// que no sea posterior a ese día. Antes del primer objetivo: null (el día no
// se evalúa).
export function objetivoVigente(objetivos, fecha) {
  let elegido = null
  for (const o of objetivos) {
    if (o.vigente_desde <= fecha && (elegido == null || o.vigente_desde > elegido.vigente_desde)) elegido = o
  }
  return elegido ? elegido.minutos_diarios : null
}

// Estado del objetivo para un día. `dia` es { segundos } (o undefined si no leyó).
export function cumplimientoDelDia(dia, objetivoMinutos) {
  const segundos = dia?.segundos ?? 0
  const minutos = Math.floor(segundos / 60)
  if (objetivoMinutos == null) {
    return { segundos, minutos, objetivoMinutos: null, porcentaje: null, cumplido: false }
  }
  return {
    segundos,
    minutos,
    objetivoMinutos,
    // Puede pasar de 100: 45 min con objetivo de 30 = 150 %.
    porcentaje: Math.round((segundos / (objetivoMinutos * 60)) * 100),
    cumplido: segundos >= objetivoMinutos * 60,
  }
}

// Set con los días en que se alcanzó el objetivo vigente de ese día.
export function diasConObjetivoCumplido(porDia, objetivos) {
  const cumplidos = new Set()
  for (const [fecha, dia] of Object.entries(porDia)) {
    const meta = objetivoVigente(objetivos, fecha)
    if (meta != null && dia.segundos >= meta * 60) cumplidos.add(fecha)
  }
  return cumplidos
}

// ---------------------------------------------------------------------------
// Períodos
// ---------------------------------------------------------------------------

// periodo: { tipo: 'mes', anio, mes } | { tipo: 'anio', anio } | { tipo: 'todo' }
export function rangoDePeriodo(periodo) {
  if (periodo.tipo === 'mes') {
    return { desde: primerDiaDelMes(periodo.anio, periodo.mes), hasta: ultimoDiaDelMes(periodo.anio, periodo.mes) }
  }
  if (periodo.tipo === 'anio') {
    return { desde: `${String(periodo.anio).padStart(4, '0')}-01-01`, hasta: `${String(periodo.anio).padStart(4, '0')}-12-31` }
  }
  return { desde: null, hasta: null }
}

// Mes anterior / año anterior. 'todo' no tiene anterior.
export function periodoAnterior(periodo) {
  if (periodo.tipo === 'mes') {
    return periodo.mes === 1
      ? { tipo: 'mes', anio: periodo.anio - 1, mes: 12 }
      : { tipo: 'mes', anio: periodo.anio, mes: periodo.mes - 1 }
  }
  if (periodo.tipo === 'anio') return { tipo: 'anio', anio: periodo.anio - 1 }
  return null
}

// Diferencia y variación porcentual. Sin % si el período anterior vale 0
// (no se puede calcular "cuánto creció" desde cero).
export function comparar(actual, anterior) {
  if (actual == null || anterior == null) return { diferencia: null, porcentaje: null }
  const diferencia = actual - anterior
  return { diferencia, porcentaje: anterior > 0 ? Math.round((diferencia / anterior) * 100) : null }
}

function sesionesEnRango(sesiones, desde, hasta) {
  return desde == null && hasta == null ? sesiones : sesiones.filter((s) => estaEnRango(s.fecha, desde, hasta))
}

// Lecturas terminadas dentro del período. En "todo" entran también las que no
// tienen fecha de fin (lecturas viejas, de antes del tracker).
function terminadasEnRango(lecturas, desde, hasta) {
  const terminadas = lecturas.filter((l) => l.estado === 'terminado')
  if (desde == null && hasta == null) return terminadas
  return terminadas.filter((l) => l.fecha_fin && estaEnRango(l.fecha_fin, desde, hasta))
}

// Todos los indicadores de un período a partir de TODAS las sesiones y
// lecturas del perfil (el período se aplica acá adentro, porque el promedio
// por día necesita saber cuándo fue la primera sesión del perfil).
export function resumenDePeriodo({ sesiones, lecturas, desde = null, hasta = null, hoy }) {
  const enPeriodo = sesionesEnRango(sesiones, desde, hasta)
  const { paginas, segundos, cantidad } = sumarSesiones(enPeriodo)
  const porDia = agruparPorDia(enPeriodo)

  let primera = null
  for (const s of sesiones) if (primera == null || s.fecha < primera) primera = s.fecha

  // Días corridos desde la primera sesión (o el inicio del período, si es
  // posterior) hasta el fin del período o hoy, lo que ocurra antes.
  let promedioPaginasPorDia = null
  if (cantidad > 0 && primera) {
    const inicio = desde && desde > primera ? desde : primera
    const fin = hasta && hasta < hoy ? hasta : hoy
    const dias = diffDias(inicio, fin) + 1
    if (dias >= 1) promedioPaginasPorDia = paginas / dias
  }

  const terminadas = terminadasEnRango(lecturas, desde, hasta)

  const generos = {}
  for (const l of terminadas) {
    const nombre = l.libros?.genero || 'Sin género'
    generos[nombre] = (generos[nombre] ?? 0) + 1
  }
  const distribucionGeneros = Object.entries(generos)
    .map(([nombre, cantidadLibros]) => ({ nombre, cantidad: cantidadLibros }))
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, 'es'))

  let libroMasLargo = null
  for (const l of terminadas) {
    const p = l.libros?.paginas
    if (p > 0 && (libroMasLargo == null || p > libroMasLargo.paginas)) {
      libroMasLargo = { lecturaId: l.id, titulo: l.libros?.titulo ?? '', paginas: p }
    }
  }

  let mejorDia = null
  for (const [fecha, dia] of Object.entries(porDia)) {
    if (mejorDia == null || dia.segundos > mejorDia.segundos) mejorDia = { fecha, segundos: dia.segundos }
  }

  const segundosPorDiaSemana = [0, 0, 0, 0, 0, 0, 0]
  for (const [fecha, dia] of Object.entries(porDia)) segundosPorDiaSemana[diaDeSemana(fecha)] += dia.segundos
  const maxSemana = Math.max(...segundosPorDiaSemana)
  const diaSemanaMasActivo = maxSemana > 0 ? segundosPorDiaSemana.indexOf(maxSemana) : null

  return {
    paginas,
    segundos,
    sesiones: cantidad,
    diasActivos: Object.keys(porDia).length,
    promedioPaginasPorDia,
    promedioDuracionSegundos: cantidad > 0 ? segundos / cantidad : null,
    velocidad: velocidadPaginasPorHora(paginas, segundos),
    librosTerminados: terminadas.length,
    // Solo tiene sentido en "todo": lecturas viejas sin fecha de fin.
    terminadosSinFecha:
      desde == null && hasta == null ? lecturas.filter((l) => l.estado === 'terminado' && !l.fecha_fin).length : 0,
    leyendoAhora: lecturas.filter((l) => l.estado === 'leyendo').length,
    generos: distribucionGeneros,
    libroMasLargo,
    mejorDia,
    segundosPorDiaSemana,
    diaSemanaMasActivo,
  }
}

// ---------------------------------------------------------------------------
// Series para los gráficos
// ---------------------------------------------------------------------------

// 12 meses de un año: libros terminados (por fecha_fin), páginas y segundos.
export function totalesPorMes(sesiones, lecturas, anio) {
  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, libros: 0, paginas: 0, segundos: 0 }))
  for (const s of sesiones) {
    if (anioDe(s.fecha) !== anio) continue
    const m = meses[mesDe(s.fecha) - 1]
    m.paginas += paginasDeSesion(s)
    m.segundos += s.duracion_segundos || 0
  }
  for (const l of lecturas) {
    if (l.estado !== 'terminado' || !l.fecha_fin || anioDe(l.fecha_fin) !== anio) continue
    meses[mesDe(l.fecha_fin) - 1].libros += 1
  }
  return meses
}

// Un total por año con datos, de menor a mayor.
export function totalesPorAnio(sesiones, lecturas) {
  const anios = {}
  const asegurar = (anio) => anios[anio] ?? (anios[anio] = { anio, libros: 0, paginas: 0, segundos: 0 })
  for (const s of sesiones) {
    const a = asegurar(anioDe(s.fecha))
    a.paginas += paginasDeSesion(s)
    a.segundos += s.duracion_segundos || 0
  }
  for (const l of lecturas) {
    if (l.estado === 'terminado' && l.fecha_fin) asegurar(anioDe(l.fecha_fin)).libros += 1
  }
  return Object.values(anios).sort((a, b) => a.anio - b.anio)
}

// Un valor por día de un mes (para el gráfico del mes).
export function totalesPorDiaDelMes(porDia, anio, mes) {
  return rangoDias(primerDiaDelMes(anio, mes), ultimoDiaDelMes(anio, mes)).map((fecha) => ({
    fecha,
    dia: Number(fecha.slice(8, 10)),
    segundos: porDia[fecha]?.segundos ?? 0,
    paginas: porDia[fecha]?.paginas ?? 0,
  }))
}

// Mes con más minutos (empate: más páginas). Limitado a un año si se indica.
export function mesMasActivo(sesiones, anio = null) {
  const meses = {}
  for (const s of sesiones) {
    if (anio != null && anioDe(s.fecha) !== anio) continue
    const clave = s.fecha.slice(0, 7)
    const m = meses[clave] ?? (meses[clave] = { anio: anioDe(s.fecha), mes: mesDe(s.fecha), segundos: 0, paginas: 0 })
    m.segundos += s.duracion_segundos || 0
    m.paginas += paginasDeSesion(s)
  }
  let mejor = null
  for (const m of Object.values(meses)) {
    if (mejor == null || m.segundos > mejor.segundos || (m.segundos === mejor.segundos && m.paginas > mejor.paginas)) {
      mejor = m
    }
  }
  return mejor
}

// ---------------------------------------------------------------------------
// Calendario anual (estilo "contribuciones" de GitHub)
// ---------------------------------------------------------------------------

// 0 = sin lectura; 1 a 4 en cuartos del día más activo del año.
export function nivelDeIntensidad(segundos, maxSegundos) {
  if (!(segundos > 0) || !(maxSegundos > 0)) return 0
  return Math.min(4, Math.max(1, Math.ceil((segundos / maxSegundos) * 4)))
}

// Devuelve semanas (de lunes a domingo) como columnas del calendario. Las
// celdas que caen fuera del año son null. Cada celda real trae el nivel de
// intensidad y si ese día se cumplió el objetivo.
export function construirCalendario({ anio, porDia, objetivos = [] }) {
  const primero = `${String(anio).padStart(4, '0')}-01-01`
  const ultimo = `${String(anio).padStart(4, '0')}-12-31`
  const inicio = inicioDeSemana(primero)
  const fin = sumarDias(ultimo, 6 - diaDeSemana(ultimo))

  let maxSegundos = 0
  for (const [fecha, dia] of Object.entries(porDia)) {
    if (anioDe(fecha) === anio && dia.segundos > maxSegundos) maxSegundos = dia.segundos
  }

  const semanas = []
  for (let cursor = inicio; cursor <= fin; cursor = sumarDias(cursor, 7)) {
    const semana = []
    for (let i = 0; i < 7; i++) {
      const fecha = sumarDias(cursor, i)
      if (anioDe(fecha) !== anio) {
        semana.push(null)
        continue
      }
      const dia = porDia[fecha]
      const segundos = dia?.segundos ?? 0
      const meta = objetivoVigente(objetivos, fecha)
      semana.push({
        fecha,
        segundos,
        paginas: dia?.paginas ?? 0,
        nSesiones: dia?.sesiones ?? 0,
        nivel: nivelDeIntensidad(segundos, maxSegundos),
        objetivoMinutos: meta,
        cumplido: meta != null && segundos >= meta * 60,
      })
    }
    semanas.push(semana)
  }

  // Columna (semana) donde cae el día 1 de cada mes, para rotular.
  const etiquetasMeses = []
  for (let mes = 1; mes <= 12; mes++) {
    etiquetasMeses.push({ mes, semana: Math.floor(diffDias(inicio, primerDiaDelMes(anio, mes)) / 7) })
  }

  return { semanas, etiquetasMeses, maxSegundos }
}

// Índice de la semana que contiene a `fecha` dentro del calendario de su año.
export function indiceDeSemana(anio, fecha) {
  const inicio = inicioDeSemana(`${String(anio).padStart(4, '0')}-01-01`)
  return Math.floor(diffDias(inicio, fecha) / 7)
}
