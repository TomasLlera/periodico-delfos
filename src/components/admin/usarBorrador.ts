'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  borrarBorrador,
  guardarBorrador,
  hayQueOfrecer,
  leerBorrador,
  leerBorradores,
  mismoContenido,
  ultimoDeNotaNueva,
  type Borrador,
  type Pendiente,
} from '@/lib/borrador'
import type { EntradaNota } from '@/lib/nota'

/**
 * El borrador local del editor, como estado de React (DEF-16, issue #17).
 *
 * 1. **Mientras se escribe, todo va al navegador** (`localStorage`) al segundo
 *    de pausa, y otra vez justo antes de mandar al servidor: si la señal se
 *    corta en el envío, lo escrito ya estaba a salvo.
 * 2. **Al abrir el editor, ofrece lo que haya quedado** sin confirmar.
 * 3. **Al volver la conexión, avisa** con lo que quedó a medias. Qué hacer lo
 *    decide el formulario: guardar se reintenta solo, publicar pregunta.
 *
 * Mientras hay una oferta sin contestar no se guarda nada: el borrador nuevo
 * pisaría al que se está ofreciendo, que puede ser el de una tarde entera.
 *
 * Viene de la rama `fix/editor-sin-senal` (15/10), con IndexedDB cambiado por
 * `localStorage` y sin la foto, que `localStorage` no guarda.
 */

const PAUSA_MS = 1000

/** `localStorage`, o `null` si el navegador no lo deja usar (modo privado viejo). */
function almacen(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

interface Opciones {
  /** El de la nota, o el que se le reservó a la nueva al abrir el editor. */
  idInicial: string
  nueva: boolean
  entrada: EntradaNota
  /** Lo que tiene la base, para no guardar ni ofrecer lo que ya está ahí. */
  guardada: EntradaNota
  /** Al recuperar: el formulario carga el borrador en sus campos. */
  alRecuperar: (borrador: Borrador) => void
  /** Al volver la señal con algo pendiente. */
  alVolverLaRed: (pendiente: Pendiente) => void
}

export function usarBorrador({ idInicial, nueva, entrada, guardada, alRecuperar, alVolverLaRed }: Opciones) {
  const [id, setId] = useState(idInicial)
  const [oferta, setOferta] = useState<Borrador | null>(null)
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)
  const [hayConexion, setHayConexion] = useState(true)

  const actual = useRef({ id, nueva, entrada, guardada })
  const pendienteActual = useRef(pendiente)
  const alVolver = useRef(alVolverLaRed)
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    actual.current = { id, nueva, entrada, guardada }
    pendienteActual.current = pendiente
    alVolver.current = alVolverLaRed
  })

  /** Escribe el borrador ya. `true` si quedó en el dispositivo (o no hacía falta). */
  const respaldar = useCallback((): boolean => {
    if (temporizador.current) clearTimeout(temporizador.current)
    temporizador.current = null

    const a = actual.current
    if (mismoContenido(a.entrada, a.guardada)) return true

    const lugar = almacen()
    return lugar !== null && guardarBorrador(lugar, {
      id: a.id,
      nueva: a.nueva,
      entrada: a.entrada,
      guardado: new Date().toISOString(),
    })
  }, [])

  /** El servidor confirmó: el borrador ya no hace falta. */
  const olvidar = useCallback(() => {
    if (temporizador.current) clearTimeout(temporizador.current)
    temporizador.current = null
    setPendiente(null)
    const lugar = almacen()
    if (lugar) borrarBorrador(lugar, actual.current.id)
  }, [])

  // Al abrir: ¿quedó algo de antes?
  useEffect(() => {
    const lugar = almacen()
    if (!lugar) return

    const encontrado = nueva ? ultimoDeNotaNueva(leerBorradores(lugar)) : leerBorrador(lugar, idInicial)
    if (!encontrado) return

    if (hayQueOfrecer(encontrado, actual.current.guardada)) setOferta(encontrado)
    else borrarBorrador(lugar, encontrado.id)
  }, [idInicial, nueva])

  // Mientras se escribe: un segundo de pausa y al dispositivo.
  useEffect(() => {
    if (oferta) return
    if (mismoContenido(entrada, guardada)) return

    if (temporizador.current) clearTimeout(temporizador.current)
    temporizador.current = setTimeout(() => void respaldar(), PAUSA_MS)

    return () => {
      if (temporizador.current) clearTimeout(temporizador.current)
    }
  }, [entrada, guardada, oferta, respaldar])

  // La señal.
  useEffect(() => {
    setHayConexion(navigator.onLine)

    const volvio = () => {
      setHayConexion(true)
      if (pendienteActual.current) alVolver.current(pendienteActual.current)
    }
    const seCorto = () => setHayConexion(false)

    window.addEventListener('online', volvio)
    window.addEventListener('offline', seCorto)
    return () => {
      window.removeEventListener('online', volvio)
      window.removeEventListener('offline', seCorto)
    }
  }, [])

  function recuperar() {
    if (!oferta) return
    // El id del borrador, no el recién reservado: si el primer envío llegó
    // antes del corte, reintentar con ese id actualiza la misma nota.
    setId(oferta.id)
    alRecuperar(oferta)
    setOferta(null)
  }

  function descartar() {
    if (!oferta) return
    const lugar = almacen()
    if (lugar) borrarBorrador(lugar, oferta.id)
    setOferta(null)
  }

  return { id, oferta, pendiente, hayConexion, setPendiente, respaldar, olvidar, recuperar, descartar }
}
