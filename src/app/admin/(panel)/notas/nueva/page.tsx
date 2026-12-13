import type { Metadata } from 'next'
import { FormularioNota } from '@/components/admin/FormularioNota'
import { getAutorQueFirma } from '@/lib/supabase/queries/autores'
import { getNotasParaEnlazar } from '@/lib/supabase/queries/notas'
import { getPartidosParaEditor } from '@/lib/supabase/queries/partidos'
import { getTemporadas } from '@/lib/supabase/queries/temporadas'

/**
 * Nota nueva.
 *
 * No crea nada al abrirse: la fila aparece recién con el primer guardado. Abrir
 * el editor y cerrarlo no tiene que dejar un borrador vacío en el listado.
 */
export const metadata: Metadata = { title: 'Nota nueva' }
export const dynamic = 'force-dynamic'

export default async function NotaNueva() {
  const [temporadas, autor, partidos, enlazables] = await Promise.all([getTemporadas(), getAutorQueFirma(), getPartidosParaEditor(), getNotasParaEnlazar()])

  // `autor` es quien va a **figurar** en la nota, que no siempre es quien la
  // escribe: desde una cuenta técnica firma el titular. La vista previa tiene
  // que mostrar eso y no el nombre de quien está sentado acá.
  //
  // El layout del panel ya redirigió si no hay sesión; esto es para el tipo.
  if (!autor) return null

  return (
    <main className="mx-auto max-w-[900px] px-4 py-8">
      <h1 className="titular mb-6 text-[1.6rem]">Nota nueva</h1>
      {/*
        El id se reserva acá y no al insertar: es lo que permite reintentar el
        primer envío después de un corte sin crear dos notas (DEF-16). La
        página es `force-dynamic`, así que cada vez que se abre el editor sale
        uno nuevo. Igual no se crea nada hasta el primer guardado.
      */}
      <FormularioNota nota={null} idReservado={crypto.randomUUID()} temporadas={temporadas} partidos={partidos} enlazables={enlazables} autor={autor} />
    </main>
  )
}
