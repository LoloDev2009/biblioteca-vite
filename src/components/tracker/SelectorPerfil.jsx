// Selector del perfil de lectura activo en el tracker. Es un <select> nativo a
// propósito: en el celular abre el selector del sistema, que es lo más cómodo
// y funciona bien con 5 o con 20 perfiles.
export default function SelectorPerfil({ perfiles, valor, onChange }) {
  return (
    <label className="tk-selector-perfil">
      <span className="tk-selector-etiqueta">Perfil de lectura</span>
      <select value={valor ?? ''} onChange={(e) => onChange(e.target.value)} aria-label="Perfil de lectura">
        {perfiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </select>
    </label>
  )
}
