import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import api from './api.ts?raw'
import { QUEBEC_BOUNDS } from './meteo'

describe('script inline de préchargement', () => {
  it('précharge les mêmes services météo que api.ts', () => {
    const ecccBase = /const ECCC_URL = '([^']+)'/.exec(api)?.[1]
    const openMeteoBase = /const url = '(https:\/\/api\.open-meteo\.com\/v1\/forecast)'/.exec(api)?.[1]
    expect(ecccBase).toBeTruthy()
    expect(openMeteoBase).toBeTruthy()
    expect(html).toContain("var ecccBase = '" + ecccBase + "'")
    expect(html).toContain("'" + openMeteoBase + "'")
    expect(api).toContain("const ECCC_SEARCH_DEG = 0.5")
    expect(html).toContain('var radius = 0.5')
    expect(html).toContain('citypageweather-realtime/items')
    expect(html).toContain('raw.githubusercontent.com/SamHazVez/pleutpasqc/radar/manifest.json')
  })

  it('filtre la même zone que QUEBEC_BOUNDS', () => {
    const [[south, west], [north, east]] = QUEBEC_BOUNDS
    expect(html).toContain('p.lat >= ' + south + ' && p.lat <= ' + north + ' && p.lon >= ' + west + ' && p.lon <= ' + east)
  })
})
