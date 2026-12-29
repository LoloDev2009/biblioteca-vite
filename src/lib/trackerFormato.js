// Formateo de números, duraciones y porcentajes para mostrar en pantalla.
// Funciones puras, sin dependencias.

export function formatearNumero(n, decimales = 0) {
  if (n == null || Number.isNaN(n)) return '—'
  return Number(n).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: decimales })
}

// 45 s · 12 min · 1 h · 1 h 05 min
export function formatearDuracion(segundos) {
  if (segundos == null || Number.isNaN(segundos)) return '—'
  const s = Math.max(0, Math.round(segundos))
  if (s < 60) return `${s} s`
  const totalMin = Math.round(s / 60)
  if (totalMin < 60) return `${totalMin} min`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`
}

// Para el reloj del cronómetro: 05:32 · 1:05:32
export function formatearCronometro(ms) {
  const total = Math.max(0, Math.floor((ms ?? 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function formatearPorcentaje(p) {
  if (p == null || Number.isNaN(p)) return '—'
  return `${formatearNumero(p)} %`
}

export function formatearVelocidad(paginasPorHora) {
  if (paginasPorHora == null || Number.isNaN(paginasPorHora)) return '—'
  return `${formatearNumero(paginasPorHora, 1)} pág/h`
}

// Minutos (con decimales) de una cantidad de segundos, para el objetivo diario.
export function segundosAMinutos(segundos) {
  return Math.floor((segundos ?? 0) / 60)
}

export function textoPaginas(n) {
  return `${formatearNumero(n)} ${n === 1 ? 'página' : 'páginas'}`
}
