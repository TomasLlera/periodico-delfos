'use client'

import { useEffect } from 'react'
import { anclaDeLectura, correccionDeGiro, type Ancla } from '@/lib/giro'

/**
 * Al girar el celular, la pantalla vuelve a mostrar lo que se estaba leyendo.
 *
 * **No dibuja nada.** Es la causa de DEF-19 (#13): al pasar de vertical a
 * horizontal la pantalla se ensancha, los párrafos y la planilla ocupan menos
 * líneas, y todo lo que está arriba se acorta. El navegador conserva `scrollY`
 * —los píxeles—, no lo que había en pantalla, así que quien estaba mirando la
 * tabla de posiciones de una ficha de partido aparecía en el pie. Medido a 360
 * px: el documento pasa de 2855 a 2374 px y la tabla queda 331 px por arriba
 * de la pantalla. El *scroll anchoring* de Chromium no lo corrige porque no se
 * aplica a un cambio de ancho del viewport.
 *
 * Cómo lo resuelve: mientras se scrollea, anota qué elemento de `<main>` está
 * en la línea de lectura y a qué altura (`anclaDeLectura`). Cuando cambia el
 * **ancho** —girar es eso—, mide dónde quedó ese mismo elemento y scrollea la
 * diferencia (`correccionDeGiro`). Un cambio sólo de alto, que es la barra de
 * direcciones del celular que aparece y se esconde, no toca nada.
 *
 * Si el navegador ya corrigió por su cuenta, la diferencia da cero y no se
 * mueve nada: no hay doble corrección. `passive: true` y un rAF por cuadro,
 * como `CompactarCabecera`.
 */
export function SostenerLecturaAlGirar() {
  useEffect(() => {
    let ancla: Ancla | null = null
    let ancho = window.innerWidth
    let pedido = 0

    const anotar = () => {
      pedido = 0
      ancla = anclaDeLectura(document, window)
    }

    const alScrollear = () => {
      if (pedido) return
      pedido = window.requestAnimationFrame(anotar)
    }

    const alCambiarTamano = () => {
      if (window.innerWidth === ancho) return
      ancho = window.innerWidth

      const delta = correccionDeGiro(ancla)
      if (delta !== 0) window.scrollBy({ top: delta, behavior: 'instant' })
      // El scroll de arriba vuelve a anotar el ancla; si no hubo scroll, se
      // anota acá, con la maqueta nueva.
      anotar()
    }

    anotar()
    window.addEventListener('scroll', alScrollear, { passive: true })
    window.addEventListener('resize', alCambiarTamano)

    return () => {
      window.removeEventListener('scroll', alScrollear)
      window.removeEventListener('resize', alCambiarTamano)
      if (pedido) window.cancelAnimationFrame(pedido)
    }
  }, [])

  return null
}
