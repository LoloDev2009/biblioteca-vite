import { useState } from 'react'
import { formatearCronometro, formatearNumero } from '../../lib/trackerFormato.js'

// Panel del cronómetro de lectura.
//  - Sin cronómetro: elegir libro + página inicial y arrancar.
//  - Con cronómetro: reloj grande, Pausar/Reanudar y Finalizar.
// Los botones son grandes a propósito: se usan con el libro en una mano.
export default function Cronometro({
  cronometro,
  corriendo,
  transcurridoMs,
  persistente,
  perfiles,
  lecturasDisponibles,
  onIniciar,
  onPausar,
  onReanudar,
  onFinalizar,
  onDescartar,
}) {
  const [lecturaId, setLecturaId] = useState('')
  const elegida = lecturasDisponibles.find((l) => l.id === lecturaId) ?? null

  if (!cronometro) {
    return (
      <section className="tk-panel tk-cronometro" aria-labelledby="tk-crono-titulo">
        <h3 id="tk-crono-titulo">Cronómetro de lectura</h3>
        {lecturasDisponibles.length === 0 ? (
          <p className="vacio">Empezá o agendá un libro para poder cronometrar tu lectura.</p>
        ) : (
          <>
            <div className="tk-crono-reloj tk-crono-reloj-quieto" aria-hidden="true">
              00:00
            </div>
            <label className="tk-campo">
              <span className="tk-campo-etiqueta">¿Qué vas a leer?</span>
              <select value={lecturaId} onChange={(e) => setLecturaId(e.target.value)}>
                <option value="">Elegí un libro…</option>
                {lecturasDisponibles.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.libros?.titulo}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="tk-btn-grande" disabled={!elegida} onClick={() => onIniciar(elegida)}>
              ▶ Iniciar cronómetro
            </button>
          </>
        )}
      </section>
    )
  }

  const perfil = perfiles.find((p) => p.id === cronometro.perfilId)
  return (
    <section className="tk-panel tk-cronometro tk-cronometro-activo" aria-labelledby="tk-crono-titulo">
      <h3 id="tk-crono-titulo">{corriendo ? 'Leyendo…' : 'Cronómetro en pausa'}</h3>
      <p className="tk-crono-libro">
        <strong>{cronometro.libroTitulo || 'Libro'}</strong>
        {perfil && <span className="tk-sesion-sub"> · {perfil.nombre}</span>}
      </p>
      <div
        className={`tk-crono-reloj ${corriendo ? '' : 'tk-crono-reloj-pausa'}`}
        role="timer"
        aria-live="off"
        aria-label={`Tiempo de lectura: ${formatearCronometro(transcurridoMs)}`}
      >
        {formatearCronometro(transcurridoMs)}
      </div>
      <p className="tk-crono-detalle">Empezaste en la página {formatearNumero(cronometro.paginaInicial)}</p>

      <div className="tk-crono-botones">
        {corriendo ? (
          <button type="button" className="tk-btn-grande btn-secundario" onClick={onPausar}>
            ⏸ Pausar
          </button>
        ) : (
          <button type="button" className="tk-btn-grande" onClick={onReanudar}>
            ▶ Reanudar
          </button>
        )}
        <button type="button" className="tk-btn-grande tk-btn-finalizar" onClick={onFinalizar}>
          ■ Finalizar
        </button>
      </div>
      <button type="button" className="tk-btn-texto tk-btn-texto-peligro" onClick={onDescartar}>
        Descartar esta sesión
      </button>
      {!persistente && (
        <p className="tk-aviso" role="status">
          Tu navegador no permite guardar el cronómetro: si cerrás o recargás la pestaña, se pierde.
        </p>
      )}
    </section>
  )
}
