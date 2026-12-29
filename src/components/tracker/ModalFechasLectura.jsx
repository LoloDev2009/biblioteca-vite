import { useState } from 'react'
import { actualizarFechasLectura } from '../../lib/seguimiento'
import { mensajeDeError } from '../../lib/errores.js'
import { validarFechasLectura } from '../../lib/trackerValidaciones.js'
import { toast } from '../../lib/toast'
import Campo from './Campo.jsx'
import ModalBase from './ModalBase.jsx'

// Editar a mano las fechas de una lectura. Sirve sobre todo para completar la
// fecha de fin de las lecturas viejas (anteriores al tracker), que no la tienen.
export default function ModalFechasLectura({ lectura, hoy, onCerrar, onGuardada }) {
  return (
    <ModalBase abierto={!!lectura} titulo="Fechas de la lectura" onCerrar={onCerrar}>
      {lectura && <Formulario lectura={lectura} hoy={hoy} onCerrar={onCerrar} onGuardada={onGuardada} />}
    </ModalBase>
  )
}

function Formulario({ lectura, hoy, onCerrar, onGuardada }) {
  const [fechaInicio, setFechaInicio] = useState(lectura.fecha_inicio ?? '')
  const [fechaFin, setFechaFin] = useState(lectura.fecha_fin ?? '')
  const [errores, setErrores] = useState({})
  const [errorGeneral, setErrorGeneral] = useState(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar(e) {
    e.preventDefault()
    if (guardando) return
    setErrorGeneral(null)
    const v = validarFechasLectura({ fechaInicio, fechaFin }, { estado: lectura.estado, hoy })
    setErrores(v.errores)
    if (!v.ok) return
    setGuardando(true)
    try {
      await actualizarFechasLectura(lectura.id, v.valor)
      toast.success('Fechas actualizadas.')
      onGuardada?.()
      onCerrar()
    } catch (err) {
      console.error('guardar (ModalFechasLectura):', err)
      setErrorGeneral(mensajeDeError(err, 'No pudimos guardar las fechas.'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={guardar} noValidate>
      <Campo etiqueta="Fecha de inicio" error={errores.fechaInicio} ayuda="Podés dejarla vacía si no la recordás.">
        <input type="date" value={fechaInicio} max={hoy} onChange={(e) => setFechaInicio(e.target.value)} disabled={guardando} />
      </Campo>
      {lectura.estado === 'terminado' && (
        <Campo etiqueta="Fecha de finalización" error={errores.fechaFin} ayuda="Con esta fecha el libro aparece en las estadísticas por mes y por año.">
          <input type="date" value={fechaFin} max={hoy} onChange={(e) => setFechaFin(e.target.value)} disabled={guardando} />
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
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
