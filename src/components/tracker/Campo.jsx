// Campo de formulario con etiqueta, ayuda y error. El error se anuncia a los
// lectores de pantalla (role="alert") y queda unido al campo con aria-describedby
// cuando el hijo recibe `aria-describedby={idError}` (opcional).
export default function Campo({ etiqueta, error, ayuda, children, className = '' }) {
  return (
    <label className={`tk-campo ${error ? 'tk-campo-con-error' : ''} ${className}`}>
      <span className="tk-campo-etiqueta">{etiqueta}</span>
      {children}
      {ayuda && !error && <span className="tk-campo-ayuda">{ayuda}</span>}
      {error && (
        <span className="tk-campo-error" role="alert">
          {error}
        </span>
      )}
    </label>
  )
}
