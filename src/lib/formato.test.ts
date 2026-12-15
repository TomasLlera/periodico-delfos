import { afterEach, describe, expect, it, vi } from 'vitest'
import { localAIso } from '@/lib/entidades/campos'
import { fechaCorta, fechaHoraPartido, fechaLarga } from '@/lib/formato'

/**
 * DEF-20 — la fecha del partido se formatea en el huso del servidor.
 *
 * El panel guarda bien: `localAIso()` traduce con -03:00 fijo, así que un
 * partido del 12/12 a las 21:00 en Mar del Plata queda en la base como
 * `2026-12-13T00:00:00.000Z`. El problema está al leer: `formato.ts` usa
 * `format()` de date-fns, que formatea en el huso del proceso. Vercel corre en
 * UTC y la ficha dice "13 de diciembre". En una máquina con hora argentina el
 * mismo código da el día correcto, por eso no se veía en local.
 *
 * Los casos en UTC están con `it.fails`: documentan el defecto sin dejar el
 * CI en rojo. Cuando se arregle, Vitest los va a marcar como fallidos y hay
 * que pasarlos a `it`.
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
    it.fails('fechaLarga debería mostrar el 12 de diciembre (muestra el 13)', () => {
      vi.stubEnv('TZ', 'UTC')
      expect(fechaLarga(DOCE_DE_DICIEMBRE_21H)).toBe('12 de diciembre de 2026')
    })

    it.fails('fechaCorta debería mostrar "12 dic" (muestra "13 dic")', () => {
      vi.stubEnv('TZ', 'UTC')
      expect(fechaCorta(DOCE_DE_DICIEMBRE_21H)).toBe('12 dic')
    })

    it.fails('fechaHoraPartido debería mostrar el sábado 12/12 a las 21:00', () => {
      vi.stubEnv('TZ', 'UTC')
      // \s+ y no un espacio: el patrón de hoy deja dos antes de la hora, que es
      // otro detalle y no lo que mide este caso.
      expect(fechaHoraPartido(DOCE_DE_DICIEMBRE_21H)).toMatch(/^sábado 12\/12,\s+21:00$/)
    })
  })
})
