// Gráfico de barras verticales hecho con CSS (sin librerías de gráficos).
// datos: [{ clave, etiqueta, valor, titulo }]  — `titulo` es el texto largo
// accesible de cada barra ("marzo: 120 páginas").
export default function GraficoBarras({ datos, formatoValor = (v) => String(v), ariaLabel, etiquetaCada = 1, compacto = false }) {
  const max = Math.max(0, ...datos.map((d) => d.valor))
  return (
    <div className={`tk-grafico ${compacto ? 'tk-grafico-compacto' : ''}`} role="list" aria-label={ariaLabel}>
      {datos.map((d, i) => {
        const alto = max > 0 && d.valor > 0 ? Math.max(4, (d.valor / max) * 100) : 0
        return (
          <div
            key={d.clave}
            className="tk-barra-col"
            role="listitem"
            aria-label={d.titulo ?? `${d.etiqueta}: ${formatoValor(d.valor)}`}
            title={d.titulo ?? `${d.etiqueta}: ${formatoValor(d.valor)}`}
          >
            <span className="tk-barra-valor">{!compacto && d.valor > 0 ? formatoValor(d.valor) : ''}</span>
            <div className="tk-barra-pilar">
              <div className={`tk-barra ${d.valor > 0 ? '' : 'tk-barra-cero'}`} style={{ height: `${alto}%` }} />
            </div>
            <span className="tk-barra-etiqueta">{i % etiquetaCada === 0 ? d.etiqueta : ''}</span>
          </div>
        )
      })}
    </div>
  )
}
