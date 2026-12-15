import { describe, expect, it } from 'vitest'
import {
  avisoSinRed,
  borrarBorrador,
  botonParaReanudar,
  claveDe,
  guardarBorrador,
  haceCuanto,
  hayQueOfrecer,
  leerBorrador,
  leerBorradores,
  quedoViejo,
  ultimoDeNotaNueva,
  type Borrador,
} from '@/lib/borrador'
import type { EntradaNota } from '@/lib/nota'

/**
 * DEF-16 (#17): el borrador local del editor. Lo escrito se copia al
 * navegador mientras se escribe, así un corte de red, una pestaña cerrada o
 * un teléfono sin batería no lo pierden.
 */

/** Un `Storage` en memoria, con la misma interfaz que `localStorage`. */
function memoria(): Storage {
  const datos = new Map<string, string>()
  return {
    get length() {
      return datos.size
    },
    key: (i) => [...datos.keys()][i] ?? null,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, String(v)),
    removeItem: (k) => void datos.delete(k),
    clear: () => datos.clear(),
  }
}

/** Un `Storage` que tira en todo, como Safari en modo privado viejo o sin espacio. */
const roto: Storage = {
  length: 0,
  key: () => {
    throw new Error('SecurityError')
  },
  getItem: () => {
    throw new Error('SecurityError')
  },
  setItem: () => {
    throw new Error('QuotaExceededError')
  },
  removeItem: () => {
    throw new Error('SecurityError')
  },
  clear: () => undefined,
}

const ENTRADA: EntradaNota = {
  titulo: 'Las Tiburonas ganaron el clásico',
  publicada_en: null,
  slug: 'las-tiburonas-ganaron-el-clasico',
  bajada: 'Una bajada.',
  cuerpo: { type: 'doc', content: [] },
  imagen_portada: null,
  imagen_alt: '',
  imagen_credito: null,
  categoria: 'cronica',
  temporada_id: null,
  partido_id: null,
  destacada: false,
  auto_post: true,
  redes: ['facebook', 'instagram', 'x'],
}

const borrador = (cambios: Partial<Borrador> = {}): Borrador => ({
  id: '0b6f3f9e-0000-4000-8000-0000000000aa',
  nueva: true,
  entrada: ENTRADA,
  guardado: '2026-12-14T15:00:00.000Z',
  ...cambios,
})

describe('el borrador en localStorage', () => {
  it('se guarda y se vuelve a leer igual', () => {
    const almacen = memoria()

    expect(guardarBorrador(almacen, borrador())).toBe(true)
    expect(leerBorrador(almacen, borrador().id)).toEqual(borrador())
  })

  it('se borra cuando el servidor confirmó', () => {
    const almacen = memoria()
    guardarBorrador(almacen, borrador())

    borrarBorrador(almacen, borrador().id)

    expect(leerBorrador(almacen, borrador().id)).toBeNull()
  })

  it('leerBorradores trae sólo los del editor, e ignora lo que no tiene la forma', () => {
    const almacen = memoria()
    guardarBorrador(almacen, borrador())
    almacen.setItem('tema', 'oscuro')
    almacen.setItem(claveDe('roto'), '{no es json')
    almacen.setItem(claveDe('incompleto'), JSON.stringify({ id: 'x' }))

    expect(leerBorradores(almacen)).toEqual([borrador()])
  })

  it('un almacenamiento que tira no rompe el editor: no guarda y no lee', () => {
    expect(guardarBorrador(roto, borrador())).toBe(false)
    expect(leerBorrador(roto, 'x')).toBeNull()
    expect(leerBorradores(roto)).toEqual([])
    expect(() => borrarBorrador(roto, 'x')).not.toThrow()
  })
})

describe('qué se ofrece al volver a abrir el editor', () => {
  it('se ofrece si dice algo que la base no tiene', () => {
    const cambiado = borrador({ entrada: { ...ENTRADA, titulo: 'Otro título' } })
    expect(hayQueOfrecer(cambiado, ENTRADA)).toBe(true)
  })

  it('no se ofrece si es igual a lo guardado, aunque las claves vengan en otro orden', () => {
    const desordenada = Object.fromEntries(Object.entries(ENTRADA).reverse()) as EntradaNota
    expect(hayQueOfrecer(borrador({ entrada: desordenada }), ENTRADA)).toBe(false)
    expect(hayQueOfrecer(null, ENTRADA)).toBe(false)
  })

  it('de las notas nuevas, ofrece la última que se escribió', () => {
    const vieja = borrador({ id: 'a', guardado: '2026-12-14T10:00:00.000Z' })
    const reciente = borrador({ id: 'b', guardado: '2026-12-14T12:00:00.000Z' })
    const deUnaExistente = borrador({ id: 'c', nueva: false, guardado: '2026-12-14T13:00:00.000Z' })

    expect(ultimoDeNotaNueva([vieja, deUnaExistente, reciente])?.id).toBe('b')
    expect(ultimoDeNotaNueva([deUnaExistente])).toBeNull()
  })

  it('avisa si la nota se guardó en el servidor después del borrador', () => {
    expect(quedoViejo(borrador(), '2026-12-14T16:00:00.000Z')).toBe(true)
    expect(quedoViejo(borrador(), '2026-12-14T14:00:00.000Z')).toBe(false)
    expect(quedoViejo(borrador(), null)).toBe(false)
  })

  it('dice hace cuánto', () => {
    const ahora = new Date('2026-12-14T15:00:00.000Z')
    expect(haceCuanto('2026-12-14T14:59:30.000Z', ahora)).toBe('recién')
    expect(haceCuanto('2026-12-14T14:55:00.000Z', ahora)).toBe('hace 5 minutos')
    expect(haceCuanto('2026-12-14T13:00:00.000Z', ahora)).toBe('hace 2 horas')
    expect(haceCuanto('2026-12-13T15:00:00.000Z', ahora)).toBe('hace 1 día')
  })
})

describe('el aviso sin red', () => {
  it('publicar: no confirma, dice que quedó en el dispositivo y que va a preguntar', () => {
    const aviso = avisoSinRed({ tipo: 'publicar', publicadaEn: null }, true)
    expect(aviso).toContain('no pudimos confirmar que la nota se haya publicado')
    expect(aviso).toContain('quedó guardado en este dispositivo')
    expect(aviso).toContain('te vamos a preguntar si publicarla')
    expect(aviso).toContain('no se va a duplicar')
  })

  it('guardar se reintenta solo', () => {
    expect(avisoSinRed({ tipo: 'guardar' }, true)).toContain('se va a guardar solo')
  })

  it('sin respaldo en el dispositivo, pide no cerrar la pestaña', () => {
    expect(avisoSinRed({ tipo: 'guardar' }, false)).toContain('No cierres esta pestaña')
  })

  it('el botón para retomar', () => {
    expect(botonParaReanudar({ tipo: 'publicar', publicadaEn: null })).toBe('Publicar ahora')
    expect(botonParaReanudar({ tipo: 'programar', publicarEn: '2026-12-15T12:00:00.000Z' })).toBe('Programar ahora')
  })
})
