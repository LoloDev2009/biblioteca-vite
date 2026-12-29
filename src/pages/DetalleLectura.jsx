import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import '../tracker.css'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import { LoadingPagina } from '../components/Loading.jsx'
import ModalConfirmacion from '../components/ModalConfirmacion.jsx'
import ModalInput from '../components/ModalInput.jsx'
import BarraProgreso from '../components/tracker/BarraProgreso.jsx'
import Campo from '../components/tracker/Campo.jsx'
import EstadoLectura, { ETIQUETAS_FORMATO } from '../components/tracker/EstadoLectura.jsx'
import ListaSesiones from '../components/tracker/ListaSesiones.jsx'
import Metrica from '../components/tracker/Metrica.jsx'
import ModalFechasLectura from '../components/tracker/ModalFechasLectura.jsx'
import ModalSesionManual from '../components/tracker/ModalSesionManual.jsx'
import ModalTerminarLectura from '../components/tracker/ModalTerminarLectura.jsx'
import Portada from '../components/tracker/Portada.jsx'
import { useCronometro } from '../hooks/useCronometro'
import { useHoy } from '../hooks/useHoy'
import { formatearFecha } from '../lib/fechas.js'
import { mensajeDeError } from '../lib/errores.js'
import { actualizarLectura } from '../lib/lecturas'
import {
  actualizarFormato,
  actualizarProgreso,
  editarNotasSesion,
  eliminarLectura,
  eliminarSesion,
  guardarPaginasTotales,
  iniciarLectura,
  listarSesionesDeLectura,
  obtenerLectura,
  pasarAPorLeer,
  reabrirLectura,
} from '../lib/seguimiento'
import { toast } from '../lib/toast'
import { calcularProgreso, estadisticasPorLectura, segundosRestantesEstimados, velocidadPaginasPorHora } from '../lib/trackerCalculos.js'
import { formatearDuracion, formatearNumero, formatearPorcentaje, formatearVelocidad } from '../lib/trackerFormato.js'
import { validarProgreso, validarPaginasTotales, validarPuntuacion, MAX_NOTAS, MAX_RESENA } from '../lib/trackerValidaciones.js'

export default function DetalleLectura() {
  const { id } = useParams()
  const navigate = useNavigate()
  const hoy = useHoy()
  const crono = useCronometro()

  const [lectura, setLectura] = useState(null)
  const [sesiones, setSesiones] = useState([])
  const [carga, setCarga] = useState('cargando') // 'cargando' | 'listo' | 'noexiste' | 'error'
  const [sesionManualAbierta, setSesionManualAbierta] = useState(false)
  const [terminando, setTerminando] = useState(false)
  const [editandoFechas, setEditandoFechas] = useState(false)
  const [sesionAEliminar, setSesionAEliminar] = useState(null)
  const [sesionNotas, setSesionNotas] = useState(null)
  const [textoNotas, setTextoNotas] = useState('')
  const [confirmarQuitar, setConfirmarQuitar] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(
    async ({ silencioso = false } = {}) => {
      if (!silencioso) setCarga('cargando')
      try {
        const l = await obtenerLectura(id)
        if (!l) {
          setCarga('noexiste')
          return
        }
        const s = await listarSesionesDeLectura(id)
        setLectura(l)
        setSesiones(s)
        setCarga('listo')
      } catch (err) {
        console.error('cargar (DetalleLectura):', err)
        if (silencioso) toast.error('No pudimos actualizar los datos.')
        else setCarga('error')
      }
    },
    [id]
  )

  useEffect(() => {
    cargar()
  }, [cargar])

  const stats = useMemo(() => (lectura ? (estadisticasPorLectura(sesiones)[lectura.id] ?? null) : null), [lectura, sesiones])

  async function ejecutar(accion, mensajeOk, mensajeError) {
    if (ocupado) return
    setOcupado(true)
    try {
      await accion()
      if (mensajeOk) toast.success(mensajeOk)
      await cargar({ silencioso: true })
    } catch (err) {
      console.error('ejecutar (DetalleLectura):', err)
      toast.error(mensajeDeError(err, mensajeError))
    } finally {
      setOcupado(false)
    }
  }

  if (carga === 'cargando') return <LoadingPagina texto="Cargando la lectura..." />
  if (carga === 'error') return <ErrorState descripcion="No pudimos cargar esta lectura." onRetry={() => cargar()} />
  if (carga === 'noexiste') {
    return (
      <div className="tk-pagina">
        <EmptyState
          icono="🔍"
          titulo="No encontramos esta lectura"
          descripcion="Puede que se haya eliminado o que el enlace no sea correcto."
          accion={
            <Link to="/lecturas" className="btn-link">
              Volver al Reading Tracker
            </Link>
          }
        />
      </div>
    )
  }

  const libro = lectura.libros
  const total = libro?.paginas ?? null
  const progreso = calcularProgreso(lectura.pagina_actual, total)
  const velocidad = stats ? velocidadPaginasPorHora(stats.paginas, stats.segundos) : null
  const restante = segundosRestantesEstimados(lectura.pagina_actual, total, velocidad)
  const cronoEnEsta = crono.cronometro?.lecturaId === lectura.id
  const notasDeSesiones = sesiones.filter((s) => s.notas).sort((a, b) => a.fecha.localeCompare(b.fecha))

  function iniciarCronometro() {
    const ok = crono.iniciar({
      lecturaId: lectura.id,
      perfilId: lectura.perfil_id,
      libroTitulo: libro?.titulo ?? '',
      paginaInicial: lectura.pagina_actual ?? 0,
    })
    if (ok) {
      toast.success('Cronómetro en marcha. Lo controlás desde el Reading Tracker.')
      navigate('/lecturas')
    } else {
      toast.info('Ya hay un cronómetro en curso. Terminalo o descartalo primero.')
    }
  }

  async function guardarNotaSesion() {
    const texto = textoNotas.trim()
    if (texto.length > MAX_NOTAS) return
    setOcupado(true)
    try {
      await editarNotasSesion(sesionNotas.id, texto)
      setSesionNotas(null)
      toast.success('Nota guardada.')
      await cargar({ silencioso: true })
    } catch (err) {
      console.error('guardarNotaSesion (DetalleLectura):', err)
      toast.error(mensajeDeError(err, 'No pudimos guardar la nota.'))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="tk-pagina tk-detalle">
      <p className="tk-migas">
        <Link to="/lecturas">← Reading Tracker</Link>
      </p>

      <header className="tk-detalle-cabecera">
        <Portada libro={libro} tamano="grande" />
        <div className="tk-detalle-info">
          <h2>{libro?.titulo}</h2>
          {libro?.autor && <p className="tk-detalle-autor">{libro.autor}</p>}
          <div className="tk-tarjeta-meta">
            <EstadoLectura estado={lectura.estado} />
            <label className="tk-formato">
              <span className="tk-sr-only">Formato de lectura</span>
              <select
                value={lectura.formato ?? ''}
                onChange={(e) => ejecutar(() => actualizarFormato(lectura.id, e.target.value), null, 'No pudimos cambiar el formato.')}
                disabled={ocupado}
                aria-label="Formato de lectura"
              >
                <option value="">Formato sin especificar</option>
                {Object.entries(ETIQUETAS_FORMATO).map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <dl className="tk-fechas">
            <div>
              <dt>Inicio</dt>
              <dd>{lectura.fecha_inicio ? formatearFecha(lectura.fecha_inicio) : '—'}</dd>
            </div>
            {lectura.estado === 'terminado' && (
              <div>
                <dt>Finalización</dt>
                <dd>{lectura.fecha_fin ? formatearFecha(lectura.fecha_fin) : 'sin fecha'}</dd>
              </div>
            )}
          </dl>
          {lectura.estado !== 'por_leer' && (
            <button type="button" className="tk-btn-texto" onClick={() => setEditandoFechas(true)}>
              Editar fechas
            </button>
          )}
          <p className="tk-enlace-libro">
            <Link to={`/libro/${lectura.libro_id}`}>Ver ficha del libro</Link>
          </p>
        </div>
      </header>

      <section className="tk-panel" aria-labelledby="tk-prog-titulo">
        <h3 id="tk-prog-titulo">Progreso</h3>
        <BarraProgreso porcentaje={progreso} etiqueta="Progreso de lectura" />
        <p className="tk-tarjeta-progreso">
          {total != null
            ? `Página ${formatearNumero(lectura.pagina_actual ?? 0)} de ${formatearNumero(total)} · ${formatearPorcentaje(progreso)}`
            : `Página ${formatearNumero(lectura.pagina_actual ?? 0)} · este libro no tiene el total de páginas cargado`}
        </p>
        <FormProgreso
          key={`${lectura.id}-${lectura.pagina_actual}-${total}`}
          lectura={lectura}
          total={total}
          ocupado={ocupado}
          onGuardar={(pagina, totalNuevo) =>
            ejecutar(
              async () => {
                if (totalNuevo && total == null) await guardarPaginasTotales(lectura.libro_id, totalNuevo)
                await actualizarProgreso(lectura.id, pagina)
              },
              'Progreso actualizado.',
              'No pudimos actualizar el progreso.'
            )
          }
        />

        <div className="tk-acciones-detalle">
          {lectura.estado === 'leyendo' && (
            <>
              <button type="button" onClick={() => setSesionManualAbierta(true)}>
                + Registrar sesión
              </button>
              <button type="button" className="btn-secundario" onClick={iniciarCronometro} disabled={!!crono.cronometro}>
                {cronoEnEsta ? '⏱ Cronómetro en curso' : '▶ Cronómetro'}
              </button>
              <button type="button" className="tk-btn-terminar" onClick={() => setTerminando(true)}>
                ✓ Marcar como terminado
              </button>
              <button
                type="button"
                className="btn-secundario"
                onClick={() => ejecutar(() => pasarAPorLeer(lectura.id), 'Pasó a tu lista de por leer.', 'No pudimos cambiar el estado.')}
                disabled={ocupado || cronoEnEsta}
              >
                Pasar a «Por leer»
              </button>
            </>
          )}
          {lectura.estado === 'por_leer' && (
            <button
              type="button"
              onClick={() =>
                ejecutar(
                  () => iniciarLectura({ libroId: lectura.libro_id, perfilId: lectura.perfil_id, estado: 'leyendo', fechaInicio: hoy }),
                  '¡A leer!',
                  'No pudimos empezar la lectura.'
                )
              }
              disabled={ocupado}
            >
              Empezar a leer
            </button>
          )}
          {lectura.estado === 'terminado' && (
            <>
              <button type="button" className="btn-secundario" onClick={() => ejecutar(() => reabrirLectura(lectura.id), 'Lectura reabierta.', 'No pudimos reabrir la lectura.')} disabled={ocupado}>
                Reabrir lectura
              </button>
              <button type="button" className="btn-secundario" onClick={() => setSesionManualAbierta(true)}>
                + Registrar sesión
              </button>
            </>
          )}
        </div>
      </section>

      <section className="tk-seccion" aria-labelledby="tk-statslec-titulo">
        <h3 id="tk-statslec-titulo">Tu lectura en números</h3>
        <div className="grid-metricas">
          <Metrica valor={stats ? formatearDuracion(stats.segundos) : '—'} etiqueta="Tiempo dedicado" />
          <Metrica valor={stats ? formatearNumero(stats.paginas) : '—'} etiqueta="Páginas leídas en sesiones" />
          <Metrica valor={formatearVelocidad(velocidad)} etiqueta="Velocidad promedio" />
          <Metrica valor={formatearNumero(stats?.sesiones ?? 0)} etiqueta="Sesiones" detalle={stats?.ultima ? `última: ${formatearFecha(stats.ultima)}` : undefined} />
          {lectura.estado === 'leyendo' && restante != null && restante > 0 && (
            <Metrica valor={`~${formatearDuracion(restante)}`} etiqueta="Tiempo estimado para terminar" detalle="según tu velocidad promedio" />
          )}
        </div>
      </section>

      {lectura.estado === 'terminado' && (
        <FormValoracion
          key={`${lectura.puntuacion}-${lectura.resena}`}
          lectura={lectura}
          ocupado={ocupado}
          onGuardar={(cambios) => ejecutar(() => actualizarLectura(lectura.id, cambios), 'Valoración guardada.', 'No pudimos guardar la valoración.')}
        />
      )}

      <section className="tk-seccion" aria-labelledby="tk-hist-titulo">
        <h3 id="tk-hist-titulo">Historial de sesiones ({sesiones.length})</h3>
        {sesiones.length === 0 ? (
          <p className="vacio">Todavía no hay sesiones registradas para este libro.</p>
        ) : (
          <ListaSesiones
            sesiones={sesiones}
            onEliminar={setSesionAEliminar}
            onEditarNotas={(s) => {
              setSesionNotas(s)
              setTextoNotas(s.notas ?? '')
            }}
          />
        )}
      </section>

      {notasDeSesiones.length > 0 && (
        <section className="tk-seccion" aria-labelledby="tk-notas-titulo">
          <h3 id="tk-notas-titulo">Mis notas</h3>
          <ul className="tk-notas">
            {notasDeSesiones.map((s) => (
              <li key={s.id}>
                <span className="tk-sesion-sub">{formatearFecha(s.fecha)} · págs. {formatearNumero(s.pagina_inicial)}–{formatearNumero(s.pagina_final)}</span>
                <p>{s.notas}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tk-seccion tk-zona-peligro">
        <button type="button" className="btn-eliminar" onClick={() => setConfirmarQuitar(true)} disabled={ocupado}>
          Quitar esta lectura
        </button>
      </section>

      <ModalSesionManual
        abierto={sesionManualAbierta}
        lecturas={[lectura]}
        lecturaInicialId={lectura.id}
        hoy={hoy}
        onCerrar={() => setSesionManualAbierta(false)}
        onGuardada={() => cargar({ silencioso: true })}
      />
      <ModalTerminarLectura lectura={terminando ? lectura : null} hoy={hoy} onCerrar={() => setTerminando(false)} onTerminada={() => cargar({ silencioso: true })} />
      <ModalFechasLectura lectura={editandoFechas ? lectura : null} hoy={hoy} onCerrar={() => setEditandoFechas(false)} onGuardada={() => cargar({ silencioso: true })} />

      <ModalConfirmacion
        abierto={!!sesionAEliminar}
        titulo="Eliminar sesión"
        descripcion="Se borra esta sesión del historial. Tu página actual no cambia: si hace falta, ajustala en «Progreso»."
        textoConfirmar="Eliminar"
        variante="danger"
        loading={ocupado}
        onCancelar={() => setSesionAEliminar(null)}
        onConfirmar={async () => {
          const s = sesionAEliminar
          await ejecutar(() => eliminarSesion(s.id), 'Sesión eliminada.', 'No pudimos eliminar la sesión.')
          setSesionAEliminar(null)
        }}
      />

      <ModalInput
        abierto={!!sesionNotas}
        titulo="Nota de la sesión"
        label="Nota"
        valor={textoNotas}
        onChange={setTextoNotas}
        requerido={false}
        error={textoNotas.trim().length > MAX_NOTAS ? `Hasta ${MAX_NOTAS} caracteres.` : null}
        loading={ocupado}
        textoConfirmar="Guardar"
        onCancelar={() => setSesionNotas(null)}
        onConfirmar={guardarNotaSesion}
      />

      <ModalConfirmacion
        abierto={confirmarQuitar}
        titulo="Quitar esta lectura"
        descripcion={`Se borra el seguimiento de este libro para este perfil: ${sesiones.length} ${sesiones.length === 1 ? 'sesión' : 'sesiones'}, la puntuación y la reseña. El libro sigue en tu biblioteca. Esto no se puede deshacer.`}
        textoConfirmar="Quitar lectura"
        variante="danger"
        loading={ocupado}
        onCancelar={() => setConfirmarQuitar(false)}
        onConfirmar={async () => {
          setOcupado(true)
          try {
            await eliminarLectura(lectura.id)
            toast.success('Lectura quitada.')
            navigate('/lecturas')
          } catch (err) {
            console.error('quitar (DetalleLectura):', err)
            toast.error(mensajeDeError(err, 'No pudimos quitar la lectura.'))
            setOcupado(false)
            setConfirmarQuitar(false)
          }
        }}
      />
    </div>
  )
}

// Actualizar la página actual a mano, sin registrar una sesión.
function FormProgreso({ lectura, total, ocupado, onGuardar }) {
  const [pagina, setPagina] = useState(String(lectura.pagina_actual ?? 0))
  const [totalNuevo, setTotalNuevo] = useState('')
  const [error, setError] = useState(null)
  const [errorTotal, setErrorTotal] = useState(null)

  function enviar(e) {
    e.preventDefault()
    const t = validarPaginasTotales(totalNuevo)
    setErrorTotal(total == null && !t.ok ? t.error : null)
    const v = validarProgreso(pagina, total ?? t.valor)
    setError(v.error)
    if (!v.ok || (total == null && !t.ok)) return
    onGuardar(v.valor, t.valor)
  }

  return (
    <form className="tk-form-progreso" onSubmit={enviar} noValidate>
      <Campo etiqueta="Actualizar página actual" error={error}>
        <input type="number" inputMode="numeric" min="0" value={pagina} onChange={(e) => setPagina(e.target.value)} disabled={ocupado} />
      </Campo>
      {total == null && (
        <Campo etiqueta="Total de páginas (opcional)" error={errorTotal} ayuda="Con el total podemos calcular el porcentaje.">
          <input type="number" inputMode="numeric" min="1" value={totalNuevo} onChange={(e) => setTotalNuevo(e.target.value)} disabled={ocupado} />
        </Campo>
      )}
      <button type="submit" className="btn-secundario" disabled={ocupado}>
        Guardar progreso
      </button>
    </form>
  )
}

// Puntuación y reseña (se guardan en la misma fila que usa la ficha del libro).
function FormValoracion({ lectura, ocupado, onGuardar }) {
  const [puntuacion, setPuntuacion] = useState(lectura.puntuacion != null ? String(lectura.puntuacion) : '')
  const [resena, setResena] = useState(lectura.resena ?? '')
  const [errores, setErrores] = useState({})

  function enviar(e) {
    e.preventDefault()
    const p = validarPuntuacion(puntuacion)
    const errs = {}
    if (!p.ok) errs.puntuacion = p.error
    if (resena.trim().length > MAX_RESENA) errs.resena = `Hasta ${MAX_RESENA} caracteres.`
    setErrores(errs)
    if (Object.keys(errs).length > 0) return
    onGuardar({ puntuacion: p.valor, resena: resena.trim() || null })
  }

  return (
    <section className="tk-panel" aria-labelledby="tk-val-titulo">
      <h3 id="tk-val-titulo">Mi calificación y reseña</h3>
      <form onSubmit={enviar} noValidate>
        <Campo etiqueta="Puntuación (0 a 5)" error={errores.puntuacion}>
          <input type="number" inputMode="decimal" min="0" max="5" step="0.5" value={puntuacion} onChange={(e) => setPuntuacion(e.target.value)} disabled={ocupado} />
        </Campo>
        <Campo etiqueta="Reseña" error={errores.resena}>
          <textarea rows={3} value={resena} onChange={(e) => setResena(e.target.value)} disabled={ocupado} />
        </Campo>
        <button type="submit" disabled={ocupado}>
          Guardar valoración
        </button>
      </form>
    </section>
  )
}
