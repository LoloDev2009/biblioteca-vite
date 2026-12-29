import { useMemo, useState } from 'react'
import { guardarPaginasTotales, registrarSesion } from '../../lib/seguimiento'
import { mensajeDeError } from '../../lib/errores.js'
import { velocidadPaginasPorHora } from '../../lib/trackerCalculos.js'
import { aEntero, validarPaginasTotales, validarSesionManual } from '../../lib/trackerValidaciones.js'
import { toast } from '../../lib/toast'
import { formatearDuracion, formatearNumero, formatearVelocidad, textoPaginas } from '../../lib/trackerFormato.js'
import Campo from './Campo.jsx'
import ModalBase from './ModalBase.jsx'

// Registro manual de una sesión de lectura (sin cronómetro).
export default function ModalSesionManual({ abierto, lecturas, lecturaInicialId, hoy, onCerrar, onGuardada }) {
  return (
    <ModalBase abierto={abierto} titulo="Registrar una sesión de lectura" onCerrar={onCerrar}>
      <Formulario lecturas={lecturas} lecturaInicialId={lecturaInicialId} hoy={hoy} onCerrar={onCerrar} onGuardada={onGuardada} />
    </ModalBase>
  )
}

function Formulario({ lecturas, lecturaInicialId, hoy, onCerrar, onGuardada }) {
  // Se ofrecen las lecturas en curso y por leer; la preseleccionada siempre entra.
  const opciones = useMemo(() => {
    const orden = { leyendo: 0, por_leer: 1, terminado: 2 }
    return lecturas
      .filter((l) => l.estado !== 'terminado' || l.id === lecturaInicialId)
      .sort((a, b) => orden[a.estado] - orden[b.estado] || (a.libros?.titulo ?? '').localeCompare(b.libros?.titulo ?? '', 'es'))
  }, [lecturas, lecturaInicialId])

  const inicial = opciones.find((l) => l.id === lecturaInicialId) ?? opciones[0] ?? null
  const [lecturaId, setLecturaId] = useState(inicial?.id ?? '')
  const [fecha, setFecha] = useState(hoy)
  const [paginaInicial, setPaginaInicial] = useState(String(inicial?.pagina_actual ?? 0))
  const [paginaFinal, setPaginaFinal] = useState('')
  const [horas, setHoras] = useState('0')
  const [minutos, setMinutos] = useState('')
  const [notas, setNotas] = useState('')
  const [paginasTotalesNuevas, setPaginasTotalesNuevas] = useState('')
  const [errores, setErrores] = useState({})
  const [errorGeneral, setErrorGeneral] = useState(null)
  const [guardando, setGuardando] = useState(false)

  const lectura = opciones.find((l) => l.id === lecturaId) ?? null
  const totalGuardado = lectura?.libros?.paginas ?? null
  const totalNuevo = validarPaginasTotales(paginasTotalesNuevas)
  const paginasTotales = totalGuardado ?? totalNuevo.valor

  function alElegirLibro(id) {
    setLecturaId(id)
    const l = opciones.find((o) => o.id === id)
    setPaginaInicial(String(l?.pagina_actual ?? 0))
    setErrores({})
  }

  // Vista previa en vivo de lo que se va a guardar.
  const ini = aEntero(paginaInicial)
  const fin = aEntero(paginaFinal)
  const seg = ((aEntero(horas || '0') || 0) * 60 + (aEntero(minutos || '0') || 0)) * 60
  const leidas = !Number.isNaN(ini) && !Number.isNaN(fin) && fin >= ini ? fin - ini : null
  const vistaPrevia = leidas != null && seg > 0 ? { leidas, velocidad: velocidadPaginasPorHora(leidas, seg) } : null

  async function guardar(e) {
    e.preventDefault()
    if (guardando || !lectura) return
    setErrorGeneral(null)
    const v = validarSesionManual({ fecha, paginaInicial, paginaFinal, horas, minutos, notas }, { hoy, paginasTotales })
    const errs = { ...v.errores }
    if (totalGuardado == null && !totalNuevo.ok) errs.paginasTotales = totalNuevo.error
    setErrores(errs)
    if (!v.ok || errs.paginasTotales) return

    setGuardando(true)
    try {
      if (totalGuardado == null && totalNuevo.valor) await guardarPaginasTotales(lectura.libro_id, totalNuevo.valor)
      const sesion = await registrarSesion({
        lecturaId: lectura.id,
        fecha: v.valor.fecha,
        paginaInicial: v.valor.paginaInicial,
        paginaFinal: v.valor.paginaFinal,
        duracionSegundos: v.valor.duracionSegundos,
        notas: v.valor.notas,
        origen: 'manual',
      })
      toast.success(`Sesión guardada: ${textoPaginas(sesion.paginas_leidas ?? v.valor.paginaFinal - v.valor.paginaInicial)} en ${formatearDuracion(v.valor.duracionSegundos)}.`)
      onGuardada?.(sesion)
      onCerrar()
    } catch (err) {
      console.error('guardar (ModalSesionManual):', err)
      setErrorGeneral(mensajeDeError(err, 'No pudimos guardar la sesión.'))
    } finally {
      setGuardando(false)
    }
  }

  if (opciones.length === 0) {
    return (
      <>
        <p className="vacio">No tenés libros para registrar. Primero empezá o agendá una lectura.</p>
        <div className="modal-acciones">
          <button type="button" onClick={onCerrar}>
            Entendido
          </button>
        </div>
      </>
    )
  }

  return (
    <form onSubmit={guardar} noValidate>
      <Campo etiqueta="Libro">
        <select value={lecturaId} onChange={(e) => alElegirLibro(e.target.value)} disabled={guardando}>
          {opciones.map((l) => (
            <option key={l.id} value={l.id}>
              {l.libros?.titulo}
              {l.estado === 'por_leer' ? ' (por leer)' : ''}
            </option>
          ))}
        </select>
      </Campo>

      <Campo etiqueta="Fecha" error={errores.fecha}>
        <input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} disabled={guardando} />
      </Campo>

      <div className="tk-fila-campos">
        <Campo etiqueta="Página inicial" error={errores.paginaInicial}>
          <input type="number" inputMode="numeric" min="0" value={paginaInicial} onChange={(e) => setPaginaInicial(e.target.value)} disabled={guardando} />
        </Campo>
        <Campo etiqueta="Página final" error={errores.paginaFinal}>
          <input type="number" inputMode="numeric" min="0" value={paginaFinal} onChange={(e) => setPaginaFinal(e.target.value)} disabled={guardando} />
        </Campo>
      </div>
      {paginasTotales != null && <p className="tk-ayuda-suelta">El libro tiene {formatearNumero(paginasTotales)} páginas.</p>}

      <fieldset className="tk-campo tk-campo-duracion">
        <legend className="tk-campo-etiqueta">Duración</legend>
        <div className="tk-fila-campos">
          <label className="tk-campo-corto">
            <input type="number" inputMode="numeric" min="0" value={horas} onChange={(e) => setHoras(e.target.value)} disabled={guardando} aria-label="Horas" />
            <span>h</span>
          </label>
          <label className="tk-campo-corto">
            <input type="number" inputMode="numeric" min="0" value={minutos} onChange={(e) => setMinutos(e.target.value)} disabled={guardando} aria-label="Minutos" />
            <span>min</span>
          </label>
        </div>
        {errores.duracion && (
          <span className="tk-campo-error" role="alert">
            {errores.duracion}
          </span>
        )}
      </fieldset>

      {totalGuardado == null && (
        <Campo
          etiqueta="Total de páginas del libro (opcional)"
          ayuda="No lo tenemos cargado. Si lo sabés, lo guardamos para calcular tu progreso."
          error={errores.paginasTotales}
        >
          <input type="number" inputMode="numeric" min="1" value={paginasTotalesNuevas} onChange={(e) => setPaginasTotalesNuevas(e.target.value)} disabled={guardando} />
        </Campo>
      )}

      <Campo etiqueta="Notas (opcional)" error={errores.notas}>
        <textarea rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} disabled={guardando} />
      </Campo>

      {vistaPrevia && (
        <p className="tk-vista-previa" aria-live="polite">
          {textoPaginas(vistaPrevia.leidas)} · {formatearVelocidad(vistaPrevia.velocidad)}
        </p>
      )}
      {errorGeneral && (
        <p className="error" role="alert">
          {errorGeneral}
        </p>
      )}

      <div className="modal-acciones">
        <button type="button" className="btn-secundario" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </button>
        <button type="submit" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar sesión'}
        </button>
      </div>
    </form>
  )
}
