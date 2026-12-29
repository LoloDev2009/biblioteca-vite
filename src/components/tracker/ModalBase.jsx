import { useEffect, useId } from 'react'
import { useFocusTrap } from '../../hooks/useFocusTrap'

// Modal para formularios del tracker. Reutiliza las clases .modal-overlay y
// .modal-caja de los modales existentes (ModalConfirmacion / ModalInput), que
// solo manejan confirmaciones y un campo de texto. Cierra con Escape y al
// tocar el fondo, salvo mientras `bloqueado` (guardando). Los hijos se montan
// solo cuando está abierto, así que cada apertura empieza con el formulario limpio.
export default function ModalBase({ abierto, titulo, descripcion, onCerrar, bloqueado = false, ancho = 'normal', children }) {
  const tituloId = useId()
  const contenedorRef = useFocusTrap(abierto)

  useEffect(() => {
    if (!abierto) return undefined
    function alTeclear(e) {
      if (e.key === 'Escape' && !bloqueado) onCerrar?.()
    }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [abierto, bloqueado, onCerrar])

  // Enfoca el primer campo al abrir.
  useEffect(() => {
    if (!abierto) return undefined
    const id = setTimeout(() => {
      const campo = contenedorRef.current?.querySelector(
        '[data-autofocus], input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'
      )
      ;(campo ?? contenedorRef.current)?.focus?.()
    }, 0)
    return () => clearTimeout(id)
  }, [abierto, contenedorRef])

  // Evita que la página de fondo se desplace mientras el modal está abierto.
  useEffect(() => {
    if (!abierto) return undefined
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = anterior
    }
  }, [abierto])

  if (!abierto) return null

  return (
    <div className="modal-overlay" onClick={() => !bloqueado && onCerrar?.()}>
      <div
        className={`modal-caja tk-modal tk-modal-${ancho}`}
        ref={contenedorRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={tituloId}>{titulo}</h3>
        {descripcion && <p className="tk-modal-desc">{descripcion}</p>}
        {children}
      </div>
    </div>
  )
}
