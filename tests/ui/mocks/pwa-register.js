// Reemplaza al módulo virtual del plugin de PWA: guarda los callbacks para que la prueba pueda
// simular «hay una versión nueva» y comprobar que se pide la actualización.
export function registerSW(opciones) {
  globalThis.__pwa = opciones
  return async (recargar) => {
    globalThis.__pwaActualizo = recargar
  }
}
