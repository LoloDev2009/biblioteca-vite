// Detección de plataforma para la PWA. Funciones PURAS: reciben los datos del
// navegador por parámetro, así se pueden probar con cualquier user-agent.

export function esIOS({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true
  // iPadOS pide por defecto la versión "de escritorio": se reconoce porque es un Mac con pantalla táctil.
  return platform === 'MacIntel' && maxTouchPoints > 1
}

// ¿Se está usando la app instalada (sin la barra del navegador)?
export function esAppInstalada({ standalone = false, displayModeStandalone = false } = {}) {
  return standalone === true || displayModeStandalone === true
}

// Navegadores embebidos de otras apps (Instagram, Facebook, WhatsApp…): desde ahí no se puede agregar a inicio.
export function esNavegadorEmbebido(userAgent = '') {
  return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|Twitter|Snapchat|GSA\//i.test(userAgent)
}

// Solo tiene sentido sugerir «Agregar a inicio» en iPhone/iPad, desde un navegador normal y si todavía no está instalada.
export function debeSugerirInstalacion(entorno) {
  return esIOS(entorno) && !esAppInstalada(entorno) && !esNavegadorEmbebido(entorno.userAgent)
}

// Lee el entorno real del navegador (solo para usar en el cliente).
export function leerEntorno() {
  if (typeof window === 'undefined') return { userAgent: '' }
  return {
    userAgent: navigator.userAgent ?? '',
    platform: navigator.platform ?? '',
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: navigator.standalone === true,
    displayModeStandalone: window.matchMedia?.('(display-mode: standalone)').matches === true,
  }
}
