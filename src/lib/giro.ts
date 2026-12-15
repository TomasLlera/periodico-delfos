/**
 * La lógica de `SostenerLecturaAlGirar`, sin el DOM real para poder testearla.
 *
 * Los tipos son estructurales a propósito: el componente les pasa `document`,
 * `window` y elementos de verdad, y los tests, objetos con la misma forma.
 */

/** Lo único que se le pide a un elemento: dónde está y si sigue en la página. */
export interface ElementoMedible {
  getBoundingClientRect(): { top: number }
  closest(selector: string): unknown
  readonly isConnected: boolean
}

export interface Ancla {
  elemento: ElementoMedible
  /** Distancia del borde superior del elemento a la parte de arriba de la pantalla, en px. */
  arriba: number
}

/**
 * La línea de lectura: 80 px desde arriba, que es el `scroll-padding-top` de
 * `globals.css`. Más arriba está la cabecera fija, que no es contenido.
 */
export const LINEA_DE_LECTURA = 80

/**
 * El elemento de `<main>` que está en la línea de lectura, y a qué altura.
 *
 * Arriba de todo no hace falta ancla: con `scrollY` en cero, girar deja la
 * pantalla en el principio y eso ya es lo correcto. Fuera de `<main>` (la
 * cabecera, el pie) tampoco: no hay nada que se esté leyendo.
 */
export function anclaDeLectura(
  documento: { elementsFromPoint(x: number, y: number): readonly ElementoMedible[] },
  ventana: { innerWidth: number; scrollY: number },
): Ancla | null {
  if (ventana.scrollY <= 0) return null

  const elemento = documento
    .elementsFromPoint(ventana.innerWidth / 2, LINEA_DE_LECTURA)
    .find((candidato) => candidato.closest('main') !== null)

  if (!elemento) return null
  return { elemento, arriba: elemento.getBoundingClientRect().top }
}

/**
 * Cuánto scrollear después de que cambió el ancho para que el ancla vuelva a
 * la altura en la que estaba. Positivo es para abajo.
 *
 * Cero si no había ancla, si el elemento ya no está en la página, o si el
 * navegador ya lo dejó en su lugar: así nunca se corrige dos veces.
 */
export function correccionDeGiro(ancla: Ancla | null): number {
  if (!ancla || !ancla.elemento.isConnected) return 0
  return Math.round(ancla.elemento.getBoundingClientRect().top - ancla.arriba)
}
