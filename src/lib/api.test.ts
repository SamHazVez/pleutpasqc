import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchForecastECCC, searchPlaces } from './api'

afterEach(() => vi.unstubAllGlobals())

describe('fetchForecastECCC', () => {
  it('uses the nearest city page forecast and converts French conditions and alerts', async () => {
    const now = Date.parse('2026-12-04T17:00:00Z')
    const payload = {
      features: [
        {
          geometry: { coordinates: [-73.45, 45.51] },
          properties: {
            hourlyForecastGroup: {
              hourlyForecasts: [{ timestamp: '2026-12-04T18:00:00Z', condition: { fr: 'Neige faible' } }],
            },
            warnings: [{
              eventIssue: { fr: 'Veille d’orages violents' },
              description: { fr: 'Veille d’orages violents en vigueur.' },
              expiryTime: { fr: '2026-12-04T20:00:00Z' },
            }],
          },
        },
        {
          geometry: { coordinates: [-73.9, 45.5] },
          properties: {
            hourlyForecastGroup: {
              hourlyForecasts: [{ timestamp: '2026-12-04T18:00:00Z', condition: { fr: 'Pluie' } }],
            },
          },
        },
      ],
    }
    const response = { ok: true, json: async () => payload } as Response
    const request = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('window', {})
    vi.stubGlobal('fetch', request)

    const forecast = await fetchForecastECCC({ name: 'Montréal', lat: 45.5, lon: -73.5 }, now)

    expect(request).toHaveBeenCalledOnce()
    expect(String(request.mock.calls[0][0])).toContain('citypageweather-realtime/items?f=json&lang=fr-CA')
    expect(forecast?.country).toBe('CA')
    expect(forecast?.hours).toEqual([
      { start: Date.parse('2026-12-04T18:00:00Z'), end: Date.parse('2026-12-04T19:00:00Z'), snowCm: 1, desc: 'Neige faible' },
      { start: now, end: Date.parse('2026-12-04T20:00:00Z'), snowCm: 0, desc: "Risque d'orage" },
    ])
  })

  it('returns null when no ECCC city forecast is available nearby', async () => {
    const response = { ok: true, json: async () => ({ features: [] }) } as Response
    vi.stubGlobal('window', {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))

    await expect(fetchForecastECCC({ name: 'Lac éloigné', lat: 50, lon: -70 }, Date.now())).resolves.toBeNull()
  })
})

describe('searchPlaces', () => {
  it('returns Quebec results from Photon without requiring a second provider response', async () => {
    const response = {
      ok: true,
      json: async () => ({
        features: [{
          geometry: { coordinates: [-73.5674, 45.5019] },
          properties: { name: 'Montréal', county: 'Montréal', countrycode: 'CA' },
        }],
      }),
    } as Response
    const request = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('fetch', request)

    await expect(searchPlaces('Montréal')).resolves.toEqual([
      { name: 'Montréal', lat: 45.5019, lon: -73.5674, area: 'Montréal', kind: 'town' },
    ])
    expect(request).toHaveBeenCalledOnce()
  })
})
