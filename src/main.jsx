import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import AvisosPWA from './components/AvisosPWA.jsx'
import { iniciarPWA } from './pwa/registro.js'
import { AuthProvider } from './context/AuthContext.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <AvisosPWA />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)

// Registra el service worker (instalación y uso sin conexión). Solo actúa en el build de producción.
iniciarPWA()
