export function useAuth() {
  return { session: { user: { id: 'U1' } }, cargando: false, cerrarSesion() {}, esAdmin: false, usuario: { id: 'U1' } }
}
export function AuthProvider({ children }) { return children }
