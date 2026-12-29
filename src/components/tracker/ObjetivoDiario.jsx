import { useMemo, useState } from 'react'
import { calcularRachas, cumplimientoDelDia, diasConObjetivoCumplido, objetivoVigente } from '../../lib/trackerCalculos.js'
import { mensajeDeError } from '../../lib/errores.js'
import { validarObjetivo } from '../../lib/trackerValidaciones.js'
import { formatearNumero, formatearPorcentaje } from '../../lib/trackerFormato.js'
import { NOMBRES_MESES, anioDe, mesDe } from '../../lib/fechas.js'
import Campo from './Campo.jsx'
import ModalBase from './ModalBase.jsx'

// Objetivo diario de lectura, en minutos: progreso de hoy, días cumplidos y racha.
export default function ObjetivoDiario({ porDia, objetivos, hoy, onGuardar }) {
  const [editando, setEditando] = useState(false)

  const meta = objetivoVigente(objetivos, hoy)
  const estadoHoy = cumplimientoDelDia(porDia[hoy], meta)
  const cumplidos = useMemo(() => diasConObjetivoCumplido(porDia, objetivos), [porDia, objetivos])
  const rachas = useMemo(() => calcularRachas(cumplidos, hoy), [cumplidos, hoy])
  const delMes = useMemo(
    () => [...cumplidos].filter((f) => anioDe(f) === anioDe(hoy) && mesDe(f) === mesDe(hoy)).length,
    [cumplidos, hoy]
  )

  return (
    <section className="tk-panel tk-objetivo" aria-labelledby="tk-obj-titulo">
      <div className="tk-panel-cabecera">
        <h3 id="tk-obj-titulo">Objetivo diario</h3>
        <button type="button" className="tk-btn-texto" onClick={() => setEditando(true)}>
          {meta == null ? 'Definir objetivo' : 'Cambiar'}
        </button>
      </div>

      {meta == null ? (
        <p className="vacio">
          Todavía no definiste cuántos minutos querés leer por día. Con un objetivo vas a ver tu cumplimiento diario y tu racha.
        </p>
      ) : (
        <>
          <p className="tk-objetivo-cifras">
            <span className="tk-objetivo-valor">{formatearNumero(estadoHoy.minutos)}</span>
            <span className="tk-objetivo-meta"> / {formatearNumero(meta)} min hoy</span>
          </p>
          <div
            className={`barra-fondo tk-barra-progreso ${estadoHoy.cumplido ? 'tk-barra-cumplida' : ''}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, estadoHoy.porcentaje)}
            aria-label="Cumplimiento del objetivo de hoy"
          >
            <div className="barra-relleno" style={{ width: `${Math.min(100, estadoHoy.porcentaje)}%` }} />
          </div>
          <p className="tk-objetivo-estado">
            {formatearPorcentaje(estadoHoy.porcentaje)} · {estadoHoy.cumplido ? '¡Objetivo cumplido! 🎉' : `te faltan ${formatearNumero(meta - estadoHoy.minutos)} min`}
          </p>
          <dl className="tk-objetivo-datos">
            <div>
              <dt>Racha de objetivos</dt>
              <dd>
                {rachas.actual} {rachas.actual === 1 ? 'día' : 'días'}
              </dd>
            </div>
            <div>
              <dt>Récord</dt>
              <dd>
                {rachas.record} {rachas.record === 1 ? 'día' : 'días'}
              </dd>
            </div>
            <div>
              <dt>Cumplidos en {NOMBRES_MESES[mesDe(hoy) - 1]}</dt>
              <dd>{delMes}</dd>
            </div>
            <div>
              <dt>Cumplidos en total</dt>
              <dd>{cumplidos.size}</dd>
            </div>
          </dl>
        </>
      )}

      <ModalBase abierto={editando} titulo="Objetivo diario de lectura" onCerrar={() => setEditando(false)}>
        {editando && <FormObjetivo actual={meta} onCerrar={() => setEditando(false)} onGuardar={onGuardar} />}
      </ModalBase>
    </section>
  )
}

function FormObjetivo({ actual, onCerrar, onGuardar }) {
  const [minutos, setMinutos] = useState(actual != null ? String(actual) : '30')
  const [error, setError] = useState(null)
  const [errorGeneral, setErrorGeneral] = useState(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar(e) {
    e.preventDefault()
    if (guardando) return
    const v = validarObjetivo(minutos)
    setError(v.error)
    if (!v.ok) return
    setGuardando(true)
    setErrorGeneral(null)
    try {
      await onGuardar(v.valor)
      onCerrar()
    } catch (err) {
      console.error('guardar (ObjetivoDiario):', err)
      setErrorGeneral(mensajeDeError(err, 'No pudimos guardar el objetivo.'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={guardar} noValidate>
      <Campo
        etiqueta="Minutos de lectura por día"
        error={error}
        ayuda="Rige desde hoy. Los días anteriores se siguen evaluando con el objetivo que tenías entonces."
      >
        <input type="number" inputMode="numeric" min="1" max="1440" value={minutos} onChange={(e) => setMinutos(e.target.value)} disabled={guardando} />
      </Campo>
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
          {guardando ? 'Guardando…' : 'Guardar objetivo'}
        </button>
      </div>
    </form>
  )
}
