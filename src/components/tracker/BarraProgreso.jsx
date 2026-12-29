// Barra de progreso. Reutiliza .barra-fondo / .barra-relleno (las mismas que
// los rankings de Estadísticas). `porcentaje` null = no se conoce el total.
export default function BarraProgreso({ porcentaje, etiqueta }) {
  if (porcentaje == null) return null
  return (
    <div
      className="barra-fondo tk-barra-progreso"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={porcentaje}
      aria-label={etiqueta ?? 'Progreso de lectura'}
    >
      <div className="barra-relleno" style={{ width: `${porcentaje}%` }} />
    </div>
  )
}
