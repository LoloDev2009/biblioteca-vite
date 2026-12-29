export const ETIQUETAS_ESTADO = { por_leer: 'Por leer', leyendo: 'Leyendo', terminado: 'Terminado' }
export const ETIQUETAS_FORMATO = { fisico: 'Físico', ebook: 'eBook' }

// Píldora de estado. Reutiliza .estado-pill del catálogo.
export default function EstadoLectura({ estado }) {
  return <span className={`estado-pill tk-estado tk-estado-${estado}`}>{ETIQUETAS_ESTADO[estado] ?? estado}</span>
}
