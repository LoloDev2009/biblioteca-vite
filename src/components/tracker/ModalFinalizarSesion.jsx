import { useState } from 'react'
import { validarFinalSesion } from '../../lib/trackerValidaciones.js'
import { formatearCronometro, formatearNumero } from '../../lib/trackerFormato.js'
import Campo from './Campo.jsx'
import ModalBase from './ModalBase.jsx'

// Confirmar la sesión del cronómetro: página final, duración (editable por si
// se olvidó pausar) y notas. `onGuardar` es async y recibe
// { paginaFinal, duracionSegundos, notas }; si lanza, se muestra el error y se
// ofrece reintentar o "guardar para después" (queda en este dispositivo).
export default function ModalFinalizarSesion({ resumen, paginasTotales, onCancelar, onGuardar, onGuardarParaDespues, onDescartar }) {
  return (
    <ModalBase abierto={!!resumen} titulo="Terminar la sesión" onCerrar={onCancelar}>
      {resumen && (
        <Formulario
          resumen={resumen}
          paginasTotales={paginasTotales}
          onCancelar={onCancelar}
          onGuardar={onGuardar}
          onGuardarParaDespues={onGuardarParaDespues}
          onDescartar={onDescartar}
        />
      )}
    </ModalBase>
  )
}

function Formulario({ resumen, paginasTotales, onCancelar, onGuardar, onGuardarParaDespues, onDescartar }) {
  const minutosMedidos = Math.round(resumen.duracionSegundos / 60)
  const [paginaFinal, setPaginaFinal] = useState(String(resumen.paginaInicial))
  const [minutos, setMinutos] = useState(String(Math.max(1, minutosMedidos)))
  const [notas, setNotas] = useState('')
  const [errores, setErrores] = useState({})
  const [errorGuardado, setErrorGuardado] = useState(null)
  const [guardando, setGuardando] = useState(false)

  const tocoLaDuracion = minutos !== String(Math.max(1, minutosMedidos))

  function armarDatos() {
    const v = validarFinalSesion({ paginaFinal, minutos, notas }, { paginaInicial: resumen.paginaInicial, paginasTotales })
    setErrores(v.errores)
    if (!v.ok) return null
    return {
      paginaFinal: v.valor.paginaFinal,
      // Si no la tocó, se guarda el tiempo exacto medido (con segundos) en vez de
      // redondearlo a minutos.
      duracionSegundos: tocoLaDuracion ? v.valor.minutos * 60 : Math.max(1, resumen.duracionSegundos),
      notas: v.valor.notas,
    }
  }

  async function guardar(e) {
    e.preventDefault()
    if (guardando) return
    const datos = armarDatos()
    if (!datos) return
    setGuardando(true)
    setErrorGuardado(null)
    try {
      await onGuardar(datos)
    } catch (err) {
      setErrorGuardado(err?.mensaje ?? 'No pudimos guardar la sesión.')
    } finally {
      setGuardando(false)
    }
  }

  function guardarParaDespues() {
    const datos = armarDatos()
    if (datos) onGuardarParaDespues(datos)
  }

  return (
    <form onSubmit={guardar} noValidate>
      <p className="tk-resumen-sesion">
        <strong>{resumen.libroTitulo || 'Libro'}</strong>
        <br />
        Tiempo medido: <strong>{formatearCronometro(resumen.duracionSegundos * 1000)}</strong> · empezaste en la página{' '}
        {formatearNumero(resumen.paginaInicial)}
      </p>

      <Campo etiqueta="¿En qué página quedaste?" error={errores.paginaFinal} ayuda={paginasTotales != null ? `El libro tiene ${formatearNumero(paginasTotales)} páginas.` : undefined}>
        <input type="number" inputMode="numeric" min="0" value={paginaFinal} onChange={(e) => setPaginaFinal(e.target.value)} disabled={guardando} data-autofocus />
      </Campo>

      <Campo
        etiqueta="Duración (minutos)"
        error={errores.minutos}
        ayuda={minutosMedidos < 1 ? 'Leíste menos de un minuto: ajustá la duración o descartá la sesión.' : 'Ajustala si te olvidaste de pausar.'}
      >
        <input type="number" inputMode="numeric" min="1" value={minutos} onChange={(e) => setMinutos(e.target.value)} disabled={guardando} />
      </Campo>

      <Campo etiqueta="Notas (opcional)" error={errores.notas}>
        <textarea rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} disabled={guardando} />
      </Campo>

      {errorGuardado && (
        <div className="tk-aviso tk-aviso-error" role="alert">
          <p>{errorGuardado}</p>
          <button type="button" className="tk-btn-chico btn-secundario" onClick={guardarParaDespues} disabled={guardando}>
            Guardar en este dispositivo y reintentar después
          </button>
        </div>
      )}

      <div className="modal-acciones">
        <button type="button" className="btn-secundario" onClick={onCancelar} disabled={guardando}>
          Seguir leyendo
        </button>
        <button type="button" className="btn-eliminar" onClick={onDescartar} disabled={guardando}>
          Descartar
        </button>
        <button type="submit" disabled={guardando}>
          {guardando ? 'Guardando…' : errorGuardado ? 'Reintentar' : 'Guardar sesión'}
        </button>
      </div>
    </form>
  )
}
