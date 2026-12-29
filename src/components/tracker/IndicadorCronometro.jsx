import '../../tracker.css'
import { useCronometro } from '../../hooks/useCronometro'
import { formatearCronometro } from '../../lib/trackerFormato.js'

// Marca discreta en el menú lateral mientras hay un cronómetro de lectura en
// curso o en pausa, para que se vea aunque estés en otra pantalla. Es un
// componente aparte a propósito: el reloj se actualiza cada segundo y así solo
// se redibuja esta etiqueta, no toda la aplicación.
export default function IndicadorCronometro() {
  const { cronometro, corriendo, transcurridoMs } = useCronometro()
  if (!cronometro) return null
  return (
    <span className={`tk-nav-crono ${corriendo ? '' : 'tk-nav-crono-pausa'}`} aria-label={corriendo ? 'Cronómetro de lectura en curso' : 'Cronómetro de lectura en pausa'}>
      {corriendo ? '⏱' : '⏸'} {formatearCronometro(transcurridoMs)}
    </span>
  )
}
