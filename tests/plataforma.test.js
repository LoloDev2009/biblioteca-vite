import test from 'node:test'
import assert from 'node:assert/strict'
import { debeSugerirInstalacion, esAppInstalada, esIOS, esNavegadorEmbebido } from '../src/lib/plataforma.js'

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0',
  ipadComoMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  macReal: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
}

test('iPhone, iPad (incluido el que se hace pasar por Mac) y lo que NO es iOS', () => {
  assert.equal(esIOS({ userAgent: UA.iphoneSafari }), true)
  assert.equal(esIOS({ userAgent: UA.iphoneChrome }), true)
  assert.equal(esIOS({ userAgent: UA.ipadComoMac, platform: 'MacIntel', maxTouchPoints: 5 }), true, 'iPadOS pide la versión de escritorio')
  assert.equal(esIOS({ userAgent: UA.macReal, platform: 'MacIntel', maxTouchPoints: 0 }), false, 'una Mac real no tiene pantalla táctil')
  assert.equal(esIOS({ userAgent: UA.androidChrome, platform: 'Linux armv8l', maxTouchPoints: 5 }), false)
  assert.equal(esIOS(), false)
})

test('app instalada: por navigator.standalone o por display-mode', () => {
  assert.equal(esAppInstalada({ standalone: true }), true)
  assert.equal(esAppInstalada({ displayModeStandalone: true }), true)
  assert.equal(esAppInstalada({}), false)
  assert.equal(esAppInstalada(), false)
})

test('navegadores embebidos de otras apps', () => {
  assert.equal(esNavegadorEmbebido(UA.iphoneInstagram), true)
  assert.equal(esNavegadorEmbebido('... [FBAN/FBIOS;FBAV/450.0]'), true)
  assert.equal(esNavegadorEmbebido(UA.iphoneSafari), false)
  assert.equal(esNavegadorEmbebido(UA.iphoneChrome), false)
})

test('cuándo sugerir «Agregar a inicio»: solo iPhone/iPad, en navegador normal y sin instalar', () => {
  assert.equal(debeSugerirInstalacion({ userAgent: UA.iphoneSafari }), true)
  assert.equal(debeSugerirInstalacion({ userAgent: UA.iphoneChrome }), true, 'Chrome en iOS también puede agregar a inicio')
  assert.equal(debeSugerirInstalacion({ userAgent: UA.iphoneSafari, standalone: true }), false, 'ya está instalada')
  assert.equal(debeSugerirInstalacion({ userAgent: UA.iphoneSafari, displayModeStandalone: true }), false)
  assert.equal(debeSugerirInstalacion({ userAgent: UA.iphoneInstagram }), false, 'desde Instagram no se puede')
  assert.equal(debeSugerirInstalacion({ userAgent: UA.androidChrome, platform: 'Linux', maxTouchPoints: 5 }), false, 'Android instala con su propio botón')
  assert.equal(debeSugerirInstalacion({ userAgent: UA.macReal, platform: 'MacIntel', maxTouchPoints: 0 }), false)
})
