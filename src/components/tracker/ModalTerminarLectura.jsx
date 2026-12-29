import { useState } from 'react'
import { guardarPaginasTotales, terminarLectura } from '../../lib/seguimiento'
import { mensajeDeError } from '../../lib/errores.js'
import { validarTerminar } from '../../lib/trackerValidaciones.js'
import { toast } from '../../lib/toast'
import Campo from './Campo.jsx'
import ModalBase from './ModalBase.jsx'

// Marca la lectura como terminada: fecha de fin, puntuación y reseña
// (opcionales; se guardan en la misma fila de `lecturas` que usa el catálogo).
export default function ModalTerminarLectura({ lectura, hoy, onCerrar, onTerminada }) {
  return (
    <ModalBase abierto={!!lectura} titulo="Terminar lectura" onCerrar={onCerrar}>
      {lectura && <Formulario lectura={lectura} hoy={hoy} onCerrar={onCerrar} onTerminada={onTerminada} />}
    </ModalBase>
  )
}

function Formulario({ lectura, hoy, onCerrar, onTerminada }) {
  const total = lectura.libros?.paginas ?? null
  const [fechaFin, setFechaFin] = useState(hoy)
  const [puntuacion, setPuntuacion] = useState(lectura.puntuacion != null ? String(lectura.puntuacion) : '')
  const [resena, setResena] = useState(lectura.resena ?? '')
  const [paginasTotales, setPaginasTotales] = useState('')
  const [errores, setErrores] = useState({})
  const [errorGeneral, setErrorGeneral] = useState(null)
  const [guardando, setGuardando] = useState(false)

  async function confirmar(e) {
    e.preventDefault()
    if (guardando) return
    setErrorGeneral(null)
    const v = validarTerminar({ fechaFin, puntuacion, resena, paginasTotales }, { fechaInicio: lectura.fecha_inicio, hoy })
    setErrores(v.errores)
    if (!v.ok) return

    setGuardando(true)
    try {
      let totalFinal = total
      if (total == null && v.valor.paginasTotales) {
        await guardarPaginasTotales(lectura.libro_id, v.valor.paginasTotales)
        totalFinal = v.valor.paginasTotales
      }
      await terminarLectura(lectura.id, {
        fechaFin: v.valor.fechaFin,
        // Al terminar, el progreso pasa al 100 % si se conoce el total.
        paginaActual: totalFinal ?? null,
        puntuacion: v.valor.puntuacion,
        resena: v.valor.resena,
      })
      toast.success(`¡Terminaste «${lectura.libros?.titulo}»!`)
      onTerminada?.()
      onCerrar()
    } catch (err) {
      console.error('confirmar (ModalTerminarLectura):', err)
      setErrorGeneral(mensajeDeError(err, 'No pudimos marcar la lectura como terminada.'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={confirmar} noValidate>
      <p className="tk-modal-desc">«{lectura.libros?.titulo}»</p>

      <Campo etiqueta="Fecha en que lo terminaste" error={errores.fechaFin}>
        <input type="date" value={fechaFin} max={hoy} min={lectura.fecha_inicio ?? undefined} onChange={(e) => setFechaFin(e.target.value)} disabled={guardando} />
      </Campo>

      <Campo etiqueta="Puntuación (0 a 5, opcional)" error={errores.puntuacion}>
        <input type="number" inputMode="decimal" min="0" max="5" step="0.5" value={puntuacion} onChange={(e) => setPuntuacion(e.target.value)} disabled={guardando} />
      </Campo>

      <Campo etiqueta="Reseña (opcional)" error={errores.resena}>
        <textarea rows={3} value={resena} onChange={(e) => setResena(e.target.value)} disabled={guardando} />
      </Campo>

      {total == null && (
        <Campo
          etiqueta="Total de páginas (opcional)"
          ayuda="Este libro no tiene las páginas cargadas. Si las sabés, las guardamos y el progreso queda en 100 %."
          error={errores.paginasTotales}
        >
          <input type="number" inputMode="numeric" min="1" value={paginasTotales} onChange={(e) => setPaginasTotales(e.target.value)} disabled={guardando} />
        </Campo>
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
          {guardando ? 'Guardando…' : 'Marcar como terminado'}
        </button>
      </div>
    </form>
  )
}
