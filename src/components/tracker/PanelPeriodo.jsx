import { useMemo, useState } from 'react'
import { NOMBRES_DIAS, NOMBRES_MESES, NOMBRES_MESES_CORTOS, anioDe, mesDe } from '../../lib/fechas.js'
import {
  comparar,
  periodoAnterior,
  rangoDePeriodo,
  resumenDePeriodo,
  mesMasActivo,
  totalesPorAnio,
  totalesPorDiaDelMes,
  totalesPorMes,
} from '../../lib/trackerCalculos.js'
import {
  formatearDuracion,
  formatearNumero,
  formatearVelocidad,
  segundosAMinutos,
} from '../../lib/trackerFormato.js'
import Delta from './Delta.jsx'
import GraficoBarras from './GraficoBarras.jsx'
import Metrica from './Metrica.jsx'

const METRICAS = {
  paginas: { etiqueta: 'Páginas', unidad: 'páginas', valor: (x) => x.paginas, formato: (v) => formatearNumero(v) },
  minutos: { etiqueta: 'Minutos', unidad: 'min', valor: (x) => segundosAMinutos(x.segundos), formato: (v) => formatearNumero(v) },
  libros: { etiqueta: 'Libros', unidad: 'libros', valor: (x) => x.libros, formato: (v) => formatearNumero(v) },
}

// Estadísticas por mes / año / todo el historial, con evolución en gráficos y
// comparación contra el período anterior.
export default function PanelPeriodo({ sesiones, lecturas, porDia, hoy }) {
  const [tipo, setTipo] = useState('anio')
  const [anio, setAnio] = useState(anioDe(hoy))
  const [mes, setMes] = useState(mesDe(hoy))
  const [metricaElegida, setMetrica] = useState('paginas')

  const aniosDisponibles = useMemo(() => {
    const set = new Set([anioDe(hoy)])
    for (const s of sesiones) set.add(anioDe(s.fecha))
    for (const l of lecturas) if (l.estado === 'terminado' && l.fecha_fin) set.add(anioDe(l.fecha_fin))
    return [...set].sort((a, b) => b - a)
  }, [sesiones, lecturas, hoy])

  const periodo = tipo === 'mes' ? { tipo, anio, mes } : tipo === 'anio' ? { tipo, anio } : { tipo }
  const anterior = periodoAnterior(periodo)

  const resumen = useMemo(
    () => resumenDePeriodo({ sesiones, lecturas, ...rangoDePeriodo(periodo), hoy }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sesiones, lecturas, hoy, tipo, anio, mes]
  )
  const resumenAnterior = useMemo(
    () => (anterior ? resumenDePeriodo({ sesiones, lecturas, ...rangoDePeriodo(anterior), hoy }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sesiones, lecturas, hoy, tipo, anio, mes]
  )

  // En un mes no hay "libros terminados por día" que graficar: se usa páginas.
  const metrica = tipo === 'mes' && metricaElegida === 'libros' ? 'paginas' : metricaElegida
  const m = METRICAS[metrica]

  const grafico = useMemo(() => {
    if (tipo === 'mes') {
      return totalesPorDiaDelMes(porDia, anio, mes).map((d) => {
        const valor = m.valor(d)
        return { clave: d.fecha, etiqueta: String(d.dia), valor, titulo: `${d.dia} de ${NOMBRES_MESES[mes - 1]}: ${m.formato(valor)} ${m.unidad}` }
      })
    }
    if (tipo === 'anio') {
      return totalesPorMes(sesiones, lecturas, anio).map((x) => {
        const valor = m.valor(x)
        return { clave: String(x.mes), etiqueta: NOMBRES_MESES_CORTOS[x.mes - 1], valor, titulo: `${NOMBRES_MESES[x.mes - 1]} ${anio}: ${m.formato(valor)} ${m.unidad}` }
      })
    }
    return totalesPorAnio(sesiones, lecturas).map((x) => {
      const valor = m.valor(x)
      return { clave: String(x.anio), etiqueta: String(x.anio), valor, titulo: `${x.anio}: ${m.formato(valor)} ${m.unidad}` }
    })
  }, [tipo, anio, mes, sesiones, lecturas, porDia, m])

  const masActivo = useMemo(() => (tipo === 'mes' ? null : mesMasActivo(sesiones, tipo === 'anio' ? anio : null)), [tipo, anio, sesiones])
  const maxGenero = Math.max(1, ...resumen.generos.map((g) => g.cantidad))
  const minutosSemana = resumen.segundosPorDiaSemana.map((s) => segundosAMinutos(s))
  const titulo = tipo === 'mes' ? `${NOMBRES_MESES[mes - 1]} de ${anio}` : tipo === 'anio' ? `Año ${anio}` : 'Todo el historial'
  const tituloAnterior = anterior
    ? anterior.tipo === 'mes'
      ? `${NOMBRES_MESES[anterior.mes - 1]} de ${anterior.anio}`
      : String(anterior.anio)
    : null

  const cmp = (campo) => (resumenAnterior ? comparar(campo(resumen), campo(resumenAnterior)) : null)

  return (
    <section className="tk-panel tk-periodo" aria-labelledby="tk-per-titulo">
      <h3 id="tk-per-titulo">Estadísticas por período</h3>

      <div className="tk-controles-periodo">
        <div className="tk-chips" role="group" aria-label="Tipo de período">
          {[
            ['mes', 'Mes'],
            ['anio', 'Año'],
            ['todo', 'Todo'],
          ].map(([clave, texto]) => (
            <button key={clave} type="button" className={`chip-filtro ${tipo === clave ? 'activo' : ''}`} aria-pressed={tipo === clave} onClick={() => setTipo(clave)}>
              {texto}
            </button>
          ))}
        </div>
        {tipo !== 'todo' && (
          <div className="tk-selects-periodo">
            {tipo === 'mes' && (
              <select value={mes} onChange={(e) => setMes(Number(e.target.value))} aria-label="Mes">
                {NOMBRES_MESES.map((nombre, i) => (
                  <option key={nombre} value={i + 1}>
                    {nombre}
                  </option>
                ))}
              </select>
            )}
            <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} aria-label="Año">
              {aniosDisponibles.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <h4 className="tk-periodo-titulo">
        {titulo}
        {tituloAnterior && <span className="tk-sesion-sub"> · comparado con {tituloAnterior}</span>}
      </h4>

      <div className="grid-metricas">
        <Metrica valor={formatearNumero(resumen.librosTerminados)} etiqueta="Libros terminados" delta={<Delta comparacion={cmp((r) => r.librosTerminados)} />} detalle={resumen.terminadosSinFecha > 0 ? `${resumen.terminadosSinFecha} sin fecha de fin` : undefined} />
        <Metrica valor={formatearNumero(resumen.paginas)} etiqueta="Páginas leídas" delta={<Delta comparacion={cmp((r) => r.paginas)} />} />
        <Metrica valor={formatearDuracion(resumen.segundos)} etiqueta="Tiempo de lectura" delta={<Delta comparacion={cmp((r) => r.segundos)} formatoDiferencia={formatearDuracion} />} />
        <Metrica valor={formatearNumero(resumen.sesiones)} etiqueta="Sesiones" delta={<Delta comparacion={cmp((r) => r.sesiones)} />} detalle={`${resumen.diasActivos} ${resumen.diasActivos === 1 ? 'día' : 'días'} con lectura`} />
        <Metrica valor={formatearVelocidad(resumen.velocidad)} etiqueta="Velocidad promedio" />
        <Metrica valor={resumen.promedioPaginasPorDia == null ? '—' : formatearNumero(resumen.promedioPaginasPorDia, 1)} etiqueta="Páginas por día (promedio)" />
      </div>

      <div className="tk-grafico-bloque">
        <div className="tk-grafico-cabecera">
          <h4>Evolución</h4>
          <div className="tk-chips" role="group" aria-label="Qué medir">
            {Object.entries(METRICAS)
              .filter(([clave]) => !(tipo === 'mes' && clave === 'libros'))
              .map(([clave, info]) => (
                <button key={clave} type="button" className={`chip-filtro ${metrica === clave ? 'activo' : ''}`} aria-pressed={metrica === clave} onClick={() => setMetrica(clave)}>
                  {info.etiqueta}
                </button>
              ))}
          </div>
        </div>
        {grafico.every((g) => g.valor === 0) ? (
          <p className="vacio">Todavía no hay datos de {m.etiqueta.toLowerCase()} para este período.</p>
        ) : (
          <GraficoBarras
            datos={grafico}
            formatoValor={m.formato}
            ariaLabel={`${m.etiqueta} — ${titulo}`}
            compacto={tipo === 'mes'}
            etiquetaCada={tipo === 'mes' ? 5 : 1}
          />
        )}
      </div>

      <div className="grid-rankings tk-extras">
        <div className="ranking-bloque">
          <h3>Géneros de lo que terminaste</h3>
          {resumen.generos.length === 0 && <p className="vacio">Sin libros terminados en este período.</p>}
          {resumen.generos.slice(0, 8).map((g) => (
            <div key={g.nombre} className="barra-ranking">
              <div className="barra-ranking-cabecera">
                <span>{g.nombre}</span>
                <span>{g.cantidad}</span>
              </div>
              <div className="barra-fondo">
                <div className="barra-relleno" style={{ width: `${Math.max(6, Math.round((g.cantidad / maxGenero) * 100))}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="ranking-bloque">
          <h3>Días de la semana</h3>
          {resumen.diaSemanaMasActivo == null ? (
            <p className="vacio">Sin sesiones en este período.</p>
          ) : (
            <>
              <GraficoBarras
                compacto
                datos={minutosSemana.map((min, i) => ({
                  clave: String(i),
                  etiqueta: NOMBRES_DIAS[i].slice(0, 3),
                  valor: min,
                  titulo: `${NOMBRES_DIAS[i]}: ${formatearNumero(min)} min`,
                }))}
                formatoValor={(v) => `${formatearNumero(v)} min`}
                ariaLabel="Minutos leídos por día de la semana"
              />
              <p className="tk-dato-suelto">
                Leés más los <strong>{NOMBRES_DIAS[resumen.diaSemanaMasActivo]}</strong>.
              </p>
            </>
          )}
        </div>
      </div>

      <dl className="tk-datos-extra">
        <div>
          <dt>Libro más largo terminado</dt>
          <dd>{resumen.libroMasLargo ? `${resumen.libroMasLargo.titulo} (${formatearNumero(resumen.libroMasLargo.paginas)} págs.)` : '—'}</dd>
        </div>
        <div>
          <dt>Mejor día</dt>
          <dd>{resumen.mejorDia ? `${resumen.mejorDia.fecha.split('-').reverse().join('/')} · ${formatearDuracion(resumen.mejorDia.segundos)}` : '—'}</dd>
        </div>
        {tipo !== 'mes' && (
          <div>
            <dt>Mes con más actividad</dt>
            <dd>{masActivo ? `${NOMBRES_MESES[masActivo.mes - 1]} de ${masActivo.anio} · ${formatearDuracion(masActivo.segundos)}` : '—'}</dd>
          </div>
        )}
        <div>
          <dt>Duración promedio de una sesión</dt>
          <dd>{resumen.promedioDuracionSegundos == null ? '—' : formatearDuracion(resumen.promedioDuracionSegundos)}</dd>
        </div>
      </dl>
    </section>
  )
}
