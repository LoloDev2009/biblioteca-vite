// Tarjeta de indicador. Usa las mismas clases que la página Estadísticas
// (.metrica-card / .metrica-valor / .metrica-etiqueta) para verse igual.
export default function Metrica({ valor, etiqueta, detalle, delta }) {
  return (
    <div className="metrica-card">
      <span className="metrica-valor">{valor}</span>
      <span className="metrica-etiqueta">{etiqueta}</span>
      {delta}
      {detalle && <span className="tk-metrica-detalle">{detalle}</span>}
    </div>
  )
}
