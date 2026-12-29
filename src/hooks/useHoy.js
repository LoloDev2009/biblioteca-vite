import { useEffect, useState } from 'react'
import { fechaLocalISO } from '../lib/fechas.js'

// "Hoy" según el reloj del dispositivo, que se actualiza solo al pasar la
// medianoche o al volver a la pestaña (el objetivo diario se reinicia a las 00:00).
export function useHoy() {
  const [hoy, setHoy] = useState(() => fechaLocalISO())
  useEffect(() => {
    const revisar = () => setHoy((actual) => {
      const nuevo = fechaLocalISO()
      return nuevo === actual ? actual : nuevo
    })
    const id = setInterval(revisar, 30000)
    document.addEventListener('visibilitychange', revisar)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', revisar)
    }
  }, [])
  return hoy
}
