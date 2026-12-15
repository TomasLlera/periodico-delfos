import { describe, expect, it } from 'vitest'
import { anclaDeLectura, correccionDeGiro, LINEA_DE_LECTURA, type ElementoMedible } from '@/lib/giro'

/** Un elemento cuya posición se puede mover, como hace el navegador al volver a maquetar. */
function elemento(top: number, enMain = true): ElementoMedible & { top: number } {
  return {
    top,
    getBoundingClientRect() {
      return { top: this.top }
    },
    closest: (selector: string) => (selector === 'main' && enMain ? {} : null),
    isConnected: true,
  }
}

function documentoCon(...pila: ElementoMedible[]) {
  const pedidos: Array<[number, number]> = []
  return {
    pedidos,
    elementsFromPoint(x: number, y: number) {
      pedidos.push([x, y])
      return pila
    },
  }
}

describe('anclaDeLectura', () => {
  it('toma el primer elemento de <main> en la línea de lectura, al medio de la pantalla', () => {
    const cabecera = elemento(0, false)
    const tabla = elemento(60)
    const documento = documentoCon(cabecera, tabla)

    const ancla = anclaDeLectura(documento, { innerWidth: 360, scrollY: 1483 })

    expect(ancla?.elemento).toBe(tabla)
    expect(ancla?.arriba).toBe(60)
    expect(documento.pedidos).toEqual([[180, LINEA_DE_LECTURA]])
  })

  it('arriba de todo no hay ancla: girar ya deja la pantalla en el principio', () => {
    expect(anclaDeLectura(documentoCon(elemento(100)), { innerWidth: 360, scrollY: 0 })).toBeNull()
  })

  it('en el pie o la cabecera no hay ancla: no se está leyendo nada', () => {
    const pie = elemento(10, false)
    expect(anclaDeLectura(documentoCon(pie), { innerWidth: 360, scrollY: 2000 })).toBeNull()
  })
})

describe('correccionDeGiro', () => {
  it('DEF-19: la tabla que estaba a 80 px quedó en -331 px, por arriba de la pantalla → subir 411', () => {
    const tabla = elemento(80)
    const ancla = anclaDeLectura(documentoCon(tabla), { innerWidth: 360, scrollY: 1483 })

    // El giro: todo lo de arriba se acortó y la tabla subió.
    tabla.top = -331

    expect(correccionDeGiro(ancla)).toBe(-411)
  })

  it('al volver a vertical, lo de arriba se alarga, la tabla baja y la corrección es bajar', () => {
    const tabla = elemento(80)
    const ancla = anclaDeLectura(documentoCon(tabla), { innerWidth: 640, scrollY: 1072 })
    tabla.top = 561

    expect(correccionDeGiro(ancla)).toBe(481)
  })

  it('si el navegador ya lo dejó en su lugar, no corrige otra vez', () => {
    const tabla = elemento(80)
    const ancla = anclaDeLectura(documentoCon(tabla), { innerWidth: 360, scrollY: 1483 })
    expect(correccionDeGiro(ancla)).toBe(0)
  })

  it('sin ancla, o con el elemento fuera de la página, no se mueve nada', () => {
    expect(correccionDeGiro(null)).toBe(0)
    const borrado = { ...elemento(80), isConnected: false }
    expect(correccionDeGiro({ elemento: borrado, arriba: 0 })).toBe(0)
  })
})
