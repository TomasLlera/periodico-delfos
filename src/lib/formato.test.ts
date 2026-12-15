import { afterEach, describe, expect, it, vi } from 'vitest'
import { localAIso } from '@/lib/entidades/campos'
import { anioEnArgentina, fechaCorta, fechaDeHoy, fechaHoraPartido, fechaLarga } from '@/lib/formato'

/**
 * DEF-20 — la fecha del partido se formateaba en el huso del servidor.
 *
 * El panel guarda bien: `localAIso()` traduce con -03:00 fijo, así que un
 * partido del 12/12 a las 21:00 en Mar del Plata queda en la base como
 * `2026-12-13T00:00:00.000Z`. El problema estaba al leer: `formato.ts` usaba
 * `format()` de date-fns, que formatea en el huso del proceso. Vercel corre en
 * UTC y la ficha decía "13 de diciembre".
 *
 * Ahora `formato.ts` lee siempre en America/Argentina/Buenos_Aires. Los casos
 * corren con TZ=UTC, que es como corre Vercel. `vitest.config.mts` fija TZ=UTC
 * para toda la suite, así que no dependen de la máquina; el `stubEnv` de cada
 * caso lo deja dicho donde importa.
 */

// Lo que guarda el panel cuando se carga "2026-12-12T21:00".
const DOCE_DE_DICIEMBRE_21H = '2026-12-13T00:00:00.000Z'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('DEF-20 — fecha del partido a las 21:00 hora argentina', () => {
  it('el panel guarda las 21:00 del 12/12 como medianoche UTC del 13', () => {
    expect(localAIso('2026-12-12T21:00')).toBe(DOCE_DE_DICIEMBRE_21H)
  })

  describe('con el servidor en America/Argentina/Buenos_Aires', () => {
    it('fechaLarga muestra el 12 de diciembre', () => {
      vi.stubEnv('TZ', 'America/Argentina/Buenos_Aires')
      expect(fechaLarga(DOCE_DE_DICIEMBRE_21H)).toBe('12 de diciembre de 2026')
    })
  })

  describe('con el servidor en UTC, como en Vercel', () => {
    it('fechaLarga muestra el 12 de diciembre', () => {
      vi.stubEnv('TZ', 'UTC')
      expect(fechaLarga(DOCE_DE_DICIEMBRE_21H)).toBe('12 de diciembre de 2026')
    })

    it('fechaCorta muestra "12 dic"', () => {
      vi.stubEnv('TZ', 'UTC')
      expect(fechaCorta(DOCE_DE_DICIEMBRE_21H)).toBe('12 dic')
    })

    it('fechaHoraPartido muestra el sábado 12/12 a las 21:00, con un solo espacio', () => {
      vi.stubEnv('TZ', 'UTC')
      expect(fechaHoraPartido(DOCE_DE_DICIEMBRE_21H)).toBe('sábado 12/12, 21:00')
    })
  })

  describe('el borde de la medianoche argentina, con el servidor en UTC', () => {
    it('a las 23:59 hora argentina sigue siendo el mismo día', () => {
      vi.stubEnv('TZ', 'UTC')
      const iso = localAIso('2026-12-12T23:59')!
      expect(iso).toBe('2026-12-13T02:59:00.000Z')
      expect(fechaLarga(iso)).toBe('12 de diciembre de 2026')
      expect(fechaHoraPartido(iso)).toBe('sábado 12/12, 23:59')
    })

    it('a las 00:30 hora argentina ya es el día siguiente', () => {
      vi.stubEnv('TZ', 'UTC')
      const iso = localAIso('2026-12-13T00:30')!
      expect(iso).toBe('2026-12-13T03:30:00.000Z')
      expect(fechaLarga(iso)).toBe('13 de diciembre de 2026')
      expect(fechaHoraPartido(iso)).toBe('domingo 13/12, 00:30')
    })
  })

  describe('anioEnArgentina, con el servidor en UTC', () => {
    it('el 31/12 a las 22:00 hora argentina sigue siendo ese año', () => {
      vi.stubEnv('TZ', 'UTC')
      expect(anioEnArgentina('2027-01-01T01:00:00.000Z')).toBe(2026)
    })
  })
})

describe('DEF-20 — un partido a las 21:30 hora argentina (00:30 UTC del día siguiente)', () => {
  // Lo que guarda el panel cuando se carga "2026-12-12T21:30".
  const DOCE_DE_DICIEMBRE_2130 = '2026-12-13T00:30:00.000Z'

  it('el panel lo guarda como las 00:30 UTC del 13', () => {
    expect(localAIso('2026-12-12T21:30')).toBe(DOCE_DE_DICIEMBRE_2130)
  })

  it('se muestra el sábado 12, no el domingo 13', () => {
    vi.stubEnv('TZ', 'UTC')
    expect(fechaLarga(DOCE_DE_DICIEMBRE_2130)).toBe('12 de diciembre de 2026')
    expect(fechaCorta(DOCE_DE_DICIEMBRE_2130)).toBe('12 dic')
    expect(fechaHoraPartido(DOCE_DE_DICIEMBRE_2130)).toBe('sábado 12/12, 21:30')
  })
})

describe('fechaDeHoy — la fecha de la cabecera', () => {
  it('a las 21:30 hora argentina sigue siendo el sábado 12, aunque el reloj diga 00:30 UTC', () => {
    vi.stubEnv('TZ', 'UTC')
    expect(fechaDeHoy(new Date('2026-12-13T00:30:00.000Z'))).toEqual({
      texto: 'sábado 12 de diciembre de 2026',
      iso: '2026-12-12',
    })
  })

  it('para un lector en Madrid también es el 12 en Mar del Plata', () => {
    vi.stubEnv('TZ', 'Europe/Madrid')
    expect(fechaDeHoy(new Date('2026-12-13T00:30:00.000Z')).iso).toBe('2026-12-12')
  })
})
