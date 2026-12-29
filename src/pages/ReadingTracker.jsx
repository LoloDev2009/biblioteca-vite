import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../tracker.css'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import { LoadingPagina, LoadingSeccion } from '../components/Loading.jsx'
import ModalConfirmacion from '../components/ModalConfirmacion.jsx'
import CalendarioActividad from '../components/tracker/CalendarioActividad.jsx'
import Cronometro from '../components/tracker/Cronometro.jsx'
import ListaLecturasCompacta from '../components/tracker/ListaLecturasCompacta.jsx'
import Metrica from '../components/tracker/Metrica.jsx'
import ModalEmpezarLectura from '../components/tracker/ModalEmpezarLectura.jsx'
import ModalFinalizarSesion from '../components/tracker/ModalFinalizarSesion.jsx'
import ModalSesionManual from '../components/tracker/ModalSesionManual.jsx'
import ObjetivoDiario from '../components/tracker/ObjetivoDiario.jsx'
import PanelPeriodo from '../components/tracker/PanelPeriodo.jsx'
import SelectorPerfil from '../components/tracker/SelectorPerfil.jsx'
import SesionesPendientes from '../components/tracker/SesionesPendientes.jsx'
import TarjetaLectura from '../components/tracker/TarjetaLectura.jsx'
import { useCronometro } from '../hooks/useCronometro'
import { useHoy } from '../hooks/useHoy'
import { usePerfilTracker } from '../hooks/usePerfilTracker'
import { mensajeDeError } from '../lib/errores.js'
import {
  guardarObjetivo,
  iniciarLectura,
  listarLecturasDePerfil,
  listarSesionesDePerfil,
  obtenerObjetivos,
  registrarSesion,
} from '../lib/seguimiento'
import { toast } from '../lib/toast'
import { agruparPorDia, calcularRachas, estadisticasPorLectura, resumenDePeriodo } from '../lib/trackerCalculos.js'
import { formatearDuracion, formatearNumero, textoPaginas } from '../lib/trackerFormato.js'

const TERMINADOS_VISIBLES = 12

// Error cuyo texto ya es apto para mostrarle a la persona (lo lee ModalFinalizarSesion).
function errorVisible(mensaje) {
  return Object.assign(new Error(mensaje), { mensaje })
}

export default function ReadingTracker() {
  const hoy = useHoy()
  const { perfiles, perfilId, setPerfilId, cargando: cargandoPerfiles, error: errorPerfiles, recargar: recargarPerfiles } = usePerfilTracker()
  const crono = useCronometro()

  const [datos, setDatos] = useState({ lecturas: [], sesiones: [], objetivos: [] })
  const [carga, setCarga] = useState('cargando') // 'cargando' | 'listo' | 'error'
  const [empezarAbierto, setEmpezarAbierto] = useState(false)
  const [sesionManual, setSesionManual] = useState({ abierto: false, lecturaId: null })
  const [cierre, setCierre] = useState(null) // resumen del cronómetro que se está terminando
  const [confirmarDescarte, setConfirmarDescarte] = useState(false)
  const [pendienteADescartar, setPendienteADescartar] = useState(null)
  const [verTodosTerminados, setVerTodosTerminados] = useState(false)

  // Carga las lecturas, sesiones y objetivos DEL PERFIL elegido. Un contador de
  // peticiones descarta respuestas viejas si se cambia de perfil rápido.
  const [peticion] = useState(() => ({ n: 0 }))
  const cargarDatos = useCallback(
    async ({ silencioso = false } = {}) => {
      if (!perfilId) return
      const id = ++peticion.n
      if (!silencioso) setCarga('cargando')
      try {
        const [lecturas, sesiones, objetivos] = await Promise.all([
          listarLecturasDePerfil(perfilId),
          listarSesionesDePerfil(perfilId),
          obtenerObjetivos(perfilId),
        ])
        if (id !== peticion.n) return
        setDatos({ lecturas, sesiones, objetivos })
        setCarga('listo')
      } catch (err) {
        if (id !== peticion.n) return
        console.error('cargarDatos (ReadingTracker):', err)
        if (silencioso) toast.error('No pudimos actualizar los datos. Recargá la página si algo se ve desactualizado.')
        else setCarga('error')
      }
    },
    [perfilId, peticion]
  )

  useEffect(() => {
    cargarDatos()
  }, [cargarDatos])

  const { lecturas, sesiones, objetivos } = datos

  const derivados = useMemo(() => {
    const porDia = agruparPorDia(sesiones)
    const statsLectura = estadisticasPorLectura(sesiones)
    const lecturaPorId = Object.fromEntries(lecturas.map((l) => [l.id, l]))
    const titulo = (l) => l.libros?.titulo ?? ''
    const leyendo = lecturas
      .filter((l) => l.estado === 'leyendo')
      .sort((a, b) => (statsLectura[b.id]?.ultima ?? '').localeCompare(statsLectura[a.id]?.ultima ?? '') || titulo(a).localeCompare(titulo(b), 'es'))
    const porLeer = lecturas.filter((l) => l.estado === 'por_leer').sort((a, b) => titulo(a).localeCompare(titulo(b), 'es'))
    const terminadas = lecturas
      .filter((l) => l.estado === 'terminado')
      .sort((a, b) => (b.fecha_fin ?? '').localeCompare(a.fecha_fin ?? '') || titulo(a).localeCompare(titulo(b), 'es'))
    return {
      porDia,
      statsLectura,
      lecturaPorId,
      leyendo,
      porLeer,
      terminadas,
      resumen: resumenDePeriodo({ sesiones, lecturas, hoy }),
      rachas: calcularRachas(Object.keys(porDia), hoy),
    }
  }, [lecturas, sesiones, hoy])

  const { porDia, statsLectura, lecturaPorId, leyendo, porLeer, terminadas, resumen, rachas } = derivados
  const lecturasParaCronometro = useMemo(() => [...leyendo, ...porLeer], [leyendo, porLeer])
  const hayCronometro = !!crono.cronometro

  // ---------------------------------------------------------------- acciones

  function abrirSesionManual(lectura) {
    setSesionManual({ abierto: true, lecturaId: lectura?.id ?? null })
  }

  function iniciarCronometroDe(lectura) {
    const ok = crono.iniciar({
      lecturaId: lectura.id,
      perfilId,
      libroTitulo: lectura.libros?.titulo ?? '',
      paginaInicial: lectura.pagina_actual ?? 0,
    })
    if (!ok) toast.info('Ya hay un cronómetro en curso. Terminalo o descartalo primero.')
  }

  function finalizarCronometro() {
    // cerrar() congela el tiempo: el cronómetro queda en pausa por si se cancela.
    setCierre(crono.cerrar())
  }

  function datosParaGuardar(resumenCierre, d) {
    return {
      lecturaId: resumenCierre.lecturaId,
      fecha: resumenCierre.fecha,
      paginaInicial: resumenCierre.paginaInicial,
      paginaFinal: d.paginaFinal,
      duracionSegundos: d.duracionSegundos,
      inicioEn: resumenCierre.inicioEn,
      finEn: resumenCierre.finEn,
      notas: d.notas,
      origen: 'cronometro',
    }
  }

  async function guardarSesionDelCronometro(d) {
    const r = cierre
    try {
      const sesion = await registrarSesion(datosParaGuardar(r, d))
      // Recién ahora, con la sesión confirmada en la base, se borra el cronómetro.
      crono.descartar()
      setCierre(null)
      toast.success(`Sesión guardada: ${textoPaginas(sesion.paginas_leidas ?? d.paginaFinal - r.paginaInicial)} en ${formatearDuracion(d.duracionSegundos)}.`)
      cargarDatos({ silencioso: true })
    } catch (err) {
      console.error('guardarSesionDelCronometro (ReadingTracker):', err)
      throw errorVisible(mensajeDeError(err, 'No pudimos guardar la sesión.'))
    }
  }

  function guardarParaDespues(d) {
    const r = cierre
    crono.agregarPendiente({ ...datosParaGuardar(r, d), perfilId: r.perfilId, libroTitulo: r.libroTitulo })
    crono.descartar()
    setCierre(null)
    toast.info('La sesión quedó guardada en este dispositivo. Reintentá cuando tengas conexión.')
  }

  function pedirDescarte() {
    setCierre(null)
    setConfirmarDescarte(true)
  }

  function confirmarDescarteCronometro() {
    crono.descartar()
    setConfirmarDescarte(false)
    toast.info('Sesión descartada.')
  }

  async function reintentarPendiente(p) {
    try {
      await registrarSesion({
        lecturaId: p.lecturaId,
        fecha: p.fecha,
        paginaInicial: p.paginaInicial,
        paginaFinal: p.paginaFinal,
        duracionSegundos: p.duracionSegundos,
        inicioEn: p.inicioEn,
        finEn: p.finEn,
        notas: p.notas ?? null,
        origen: p.origen ?? 'cronometro',
      })
      crono.quitarPendiente(p.idLocal)
      toast.success('Sesión guardada.')
      cargarDatos({ silencioso: true })
    } catch (err) {
      console.error('reintentarPendiente (ReadingTracker):', err)
      toast.error(mensajeDeError(err, 'Todavía no pudimos guardar la sesión.'))
    }
  }

  async function guardarObjetivoDiario(minutos) {
    await guardarObjetivo(perfilId, minutos, hoy)
    toast.success('Objetivo diario guardado.')
    cargarDatos({ silencioso: true })
  }

  async function empezarDesdePorLeer(lectura) {
    try {
      await iniciarLectura({ libroId: lectura.libro_id, perfilId, estado: 'leyendo', fechaInicio: hoy })
      toast.success(`Empezaste «${lectura.libros?.titulo}».`)
      cargarDatos({ silencioso: true })
    } catch (err) {
      console.error('empezarDesdePorLeer (ReadingTracker):', err)
      toast.error(mensajeDeError(err, 'No pudimos empezar la lectura.'))
    }
  }

  // ------------------------------------------------------------------ vistas

  if (cargandoPerfiles) return <LoadingPagina texto="Cargando el Reading Tracker..." />
  if (errorPerfiles) return <ErrorState descripcion={errorPerfiles} onRetry={recargarPerfiles} />

  if (perfiles.length === 0) {
    return (
      <div className="tk-pagina">
        <h2>Reading Tracker</h2>
        <EmptyState
          icono="👤"
          titulo="Primero creá un perfil de lectura"
          descripcion="El Reading Tracker lleva el seguimiento de cada persona por separado. Creá al menos un perfil para empezar."
          accion={
            <Link to="/perfiles" className="btn-link">
              Ir a Perfiles
            </Link>
          }
        />
      </div>
    )
  }

  const cierrePaginasTotales = cierre ? (lecturaPorId[cierre.lecturaId]?.libros?.paginas ?? null) : null
  const terminadasVisibles = verTodosTerminados ? terminadas : terminadas.slice(0, TERMINADOS_VISIBLES)

  return (
    <div className="tk-pagina">
      <header className="tk-encabezado">
        <div>
          <h2>Reading Tracker</h2>
          <p className="tk-subtitulo">Tu historial de lectura, sesión por sesión.</p>
        </div>
        <SelectorPerfil perfiles={perfiles} valor={perfilId} onChange={setPerfilId} />
      </header>

      <div className="tk-acciones-principales">
        <button type="button" onClick={() => setEmpezarAbierto(true)}>
          + Empezar lectura
        </button>
        <button type="button" className="btn-secundario" onClick={() => abrirSesionManual(null)} disabled={carga !== 'listo'}>
          ✎ Registrar sesión
        </button>
      </div>

      <SesionesPendientes pendientes={crono.pendientes} onReintentar={reintentarPendiente} onDescartar={setPendienteADescartar} />

      {carga === 'cargando' && !hayCronometro && <LoadingSeccion texto="Cargando tu actividad..." />}
      {carga === 'error' && <ErrorState descripcion="No pudimos cargar tu actividad de lectura." onRetry={() => cargarDatos()} />}

      {(carga === 'listo' || hayCronometro) && (
        <div className="tk-grid-superior">
          <Cronometro
            cronometro={crono.cronometro}
            corriendo={crono.corriendo}
            transcurridoMs={crono.transcurridoMs}
            persistente={crono.persistente}
            perfiles={perfiles}
            lecturasDisponibles={lecturasParaCronometro}
            onIniciar={iniciarCronometroDe}
            onPausar={crono.pausar}
            onReanudar={crono.reanudar}
            onFinalizar={finalizarCronometro}
            onDescartar={() => setConfirmarDescarte(true)}
          />
          {carga === 'listo' && <ObjetivoDiario porDia={porDia} objetivos={objetivos} hoy={hoy} onGuardar={guardarObjetivoDiario} />}
        </div>
      )}

      {carga === 'listo' && (
        <>
          <section className="tk-seccion" aria-labelledby="tk-leyendo-titulo">
            <h3 id="tk-leyendo-titulo">Leyendo ahora</h3>
            {leyendo.length === 0 ? (
              <EmptyState
                icono="📖"
                titulo="No estás leyendo nada ahora"
                descripcion="Elegí un libro de tu biblioteca para empezar a registrar tu progreso."
                accion={<button type="button" onClick={() => setEmpezarAbierto(true)}>Empezar una lectura</button>}
              />
            ) : (
              <div className="tk-grid-tarjetas">
                {leyendo.map((l) => (
                  <TarjetaLectura
                    key={l.id}
                    lectura={l}
                    estadisticas={statsLectura[l.id]}
                    cronometroEnEsta={crono.cronometro?.lecturaId === l.id}
                    hayCronometro={hayCronometro}
                    onRegistrarSesion={abrirSesionManual}
                    onIniciarCronometro={iniciarCronometroDe}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="tk-seccion" aria-labelledby="tk-resumen-titulo">
            <h3 id="tk-resumen-titulo">Resumen general</h3>
            {sesiones.length === 0 && (
              <p className="vacio">Todavía no registraste sesiones. Con la primera vas a ver acá tus estadísticas.</p>
            )}
            <div className="grid-metricas">
              <Metrica valor={formatearNumero(resumen.librosTerminados)} etiqueta="Libros terminados" detalle={resumen.terminadosSinFecha > 0 ? `${formatearNumero(resumen.terminadosSinFecha)} sin fecha de fin` : undefined} />
              <Metrica valor={formatearNumero(resumen.leyendoAhora)} etiqueta="Leyendo ahora" />
              <Metrica valor={formatearNumero(resumen.paginas)} etiqueta="Páginas leídas" />
              <Metrica valor={formatearDuracion(resumen.segundos)} etiqueta="Tiempo de lectura" />
              <Metrica valor={resumen.promedioPaginasPorDia == null ? '—' : formatearNumero(resumen.promedioPaginasPorDia, 1)} etiqueta="Páginas por día (promedio)" />
              <Metrica valor={resumen.promedioDuracionSegundos == null ? '—' : formatearDuracion(resumen.promedioDuracionSegundos)} etiqueta="Duración promedio de sesión" />
              <Metrica valor={`${rachas.actual} ${rachas.actual === 1 ? 'día' : 'días'}`} etiqueta="Racha actual de lectura" />
              <Metrica valor={`${rachas.record} ${rachas.record === 1 ? 'día' : 'días'}`} etiqueta="Récord de racha" />
            </div>
          </section>

          <PanelPeriodo sesiones={sesiones} lecturas={lecturas} porDia={porDia} hoy={hoy} />

          <CalendarioActividad sesiones={sesiones} porDia={porDia} objetivos={objetivos} lecturaPorId={lecturaPorId} hoy={hoy} />

          {porLeer.length > 0 && (
            <section className="tk-seccion" aria-labelledby="tk-porleer-titulo">
              <h3 id="tk-porleer-titulo">Por leer ({porLeer.length})</h3>
              <ListaLecturasCompacta
                lecturas={porLeer}
                tipo="por_leer"
                accion={(l) => (
                  <button type="button" className="tk-btn-chico" onClick={() => empezarDesdePorLeer(l)}>
                    Empezar
                  </button>
                )}
              />
            </section>
          )}

          <section className="tk-seccion" aria-labelledby="tk-terminados-titulo">
            <h3 id="tk-terminados-titulo">Terminados ({terminadas.length})</h3>
            {terminadas.length === 0 ? (
              <p className="vacio">Todavía no terminaste ningún libro con este perfil.</p>
            ) : (
              <>
                <ListaLecturasCompacta lecturas={terminadasVisibles} tipo="terminado" />
                {terminadas.length > TERMINADOS_VISIBLES && (
                  <button type="button" className="btn-secundario tk-ver-mas" onClick={() => setVerTodosTerminados((v) => !v)}>
                    {verTodosTerminados ? 'Ver menos' : `Ver los ${terminadas.length} terminados`}
                  </button>
                )}
              </>
            )}
          </section>
        </>
      )}

      <ModalEmpezarLectura
        abierto={empezarAbierto}
        perfiles={perfiles}
        perfilId={perfilId}
        lecturas={lecturas}
        hoy={hoy}
        onCerrar={() => setEmpezarAbierto(false)}
        onCreada={() => cargarDatos({ silencioso: true })}
      />

      <ModalSesionManual
        abierto={sesionManual.abierto}
        lecturas={lecturas}
        lecturaInicialId={sesionManual.lecturaId}
        hoy={hoy}
        onCerrar={() => setSesionManual({ abierto: false, lecturaId: null })}
        onGuardada={() => cargarDatos({ silencioso: true })}
      />

      <ModalFinalizarSesion
        resumen={cierre}
        paginasTotales={cierrePaginasTotales}
        onCancelar={() => setCierre(null)}
        onGuardar={guardarSesionDelCronometro}
        onGuardarParaDespues={guardarParaDespues}
        onDescartar={pedirDescarte}
      />

      <ModalConfirmacion
        abierto={confirmarDescarte}
        titulo="Descartar la sesión"
        descripcion="Se pierde el tiempo cronometrado y no se registra nada. ¿Descartar?"
        textoConfirmar="Descartar"
        variante="danger"
        onCancelar={() => setConfirmarDescarte(false)}
        onConfirmar={confirmarDescarteCronometro}
      />

      <ModalConfirmacion
        abierto={!!pendienteADescartar}
        titulo="Descartar sesión sin guardar"
        descripcion="Esta sesión no llegó a guardarse. Si la descartás se pierde para siempre."
        textoConfirmar="Descartar"
        variante="danger"
        onCancelar={() => setPendienteADescartar(null)}
        onConfirmar={() => {
          crono.quitarPendiente(pendienteADescartar.idLocal)
          setPendienteADescartar(null)
        }}
      />
    </div>
  )
}
