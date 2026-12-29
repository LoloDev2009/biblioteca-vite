import { formatearNumero } from '../../lib/trackerFormato.js'

// Variación respecto del período anterior: ▲ 12 % / ▼ 5 % / sin cambios.
// `comparacion` = { diferencia, porcentaje } (ver comparar() en trackerCalculos).
// `formatoDiferencia` da formato a la diferencia absoluta cuando no hay porcentaje
// (p. ej. duración: segundos -> «1 h 15 min»; por defecto, un número).
export default function Delta({ comparacion, formatoDiferencia = formatearNumero, sufijoAnterior = 'vs. período anterior' }) {
  if (!comparacion || comparacion.diferencia == null) return null
  const { diferencia, porcentaje } = comparacion
  if (diferencia === 0) return <span className="tk-delta tk-delta-igual">= igual que antes</span>
  const sube = diferencia > 0
  const texto = porcentaje != null ? `${formatearNumero(Math.abs(porcentaje))} %` : `${sube ? '+' : '−'}${formatoDiferencia(Math.abs(diferencia))}`
  return (
    <span className={`tk-delta ${sube ? 'tk-delta-sube' : 'tk-delta-baja'}`} title={sufijoAnterior}>
      {sube ? '▲' : '▼'} {texto}
    </span>
  )
}
