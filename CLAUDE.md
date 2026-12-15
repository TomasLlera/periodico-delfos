# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Periódico Delfos

Medio digital de Mar del Plata dedicado al fútbol femenino de Aldosivi. Un solo autor
(Charlie Redondo). Migración desde WordPress. El corazón del proyecto es estructurar los
datos del partido — goles, formaciones, tarjetas, goleadoras — para que dejen de escribirse
a mano dentro del texto de las notas. Al publicar, cada nota se auto-postea a Facebook,
Instagram y X.

El plan completo está en `periodico-delfos-blueprint-v2.md`. El Build Order es la
sección 10. El estado real del build (qué está hecho, qué decisiones no hay que
volver a discutir, cuál es la próxima tarea) está en `HANDOFF.md` — leerlo antes
de asumir que algo de la Architecture de abajo ya existe: es la estructura
objetivo del blueprint, no necesariamente lo que hay hoy en `src/`.

## Commands

- `pnpm dev` — Desarrollo
- `pnpm build` / `pnpm lint` / `pnpm test`
- `pnpm test:watch` — Vitest en modo watch
- `npx vitest run ruta/al/archivo.test.ts` — Un solo archivo de test
- `npx inngest-cli dev` — Auto-posting local (terminal aparte)
- `pnpm test:e2e` — Suite de navegador. Los tests del panel necesitan el
  usuario de prueba: `pnpm tsx scripts/usuario-e2e.ts --crear` una vez.
- `pnpm dlx supabase db push` — Aplicar migraciones
- `pnpm dlx supabase gen types typescript --project-id <id> > src/lib/supabase/types.ts`

> `pnpm lint` anda desde el 11/10/2026. Estuvo roto meses: el `eslint.config.mjs`
> del scaffolding importaba `eslint-config-next/core-web-vitals` como si fuera
> flat config, y no lo es. Ahora pasa por `FlatCompat`. Quedan 5 warnings de
> `<img>`, todos deliberados y explicados en su componente.

## Tech Stack

Next.js 15 (App Router) + TypeScript strict + Tailwind v4 + shadcn/ui + Supabase
(Postgres/Auth/Storage/RLS) + TipTap + Inngest + Meta Graph API & X API v2 + Vercel.

> Next está fijado en 15 a propósito. Next 16 cambia APIs y convenciones respecto de lo
> que este proyecto asume; no subir de versión sin revisar el blueprint.

## Architecture

- `src/app/` — Rutas públicas + `/admin`
- `src/components/` — layout, content, portada, listado, partido, temporada, plantel,
  jugadora, y más adelante admin y ui
- `src/lib/` — supabase/, tiptap/, social/, inngest/, seo.ts, formato.ts,
  clima.ts, y la lógica pura de cada página con sus tests: partido.ts,
  temporada.ts, plantel.ts, jugadora.ts, busqueda.ts, paginacion.ts
- `src/actions/` — Server Actions (publicar, eventos)
- `supabase/migrations/` — Schema completo, 0001–0009
- `scripts/` — migrate-wp.ts, generate-redirects.ts, usuario-e2e.ts

### Data Flow

Lectura: Server Components → Supabase (ISR 60s). Publicación: un Server Action actualiza
`notas`, revalida las rutas y emite `nota/publicada` a Inngest; la función durable hace
fan-out a FB/IG/X con reintentos e idempotencia vía `social_posts`. Nada de posteo inline
en el request.

### Key Patterns

- Server Components por defecto. `"use client"` sólo en `BotonesCompartir`,
  `PlanillaPartido` (es plegable), `NavPrincipal` (necesita la ruta actual para
  `aria-current`) y `FechaDeHoy` (la portada se prerenderiza y la fecha se
  congelaría en el build) y `Ventana` (`<dialog>` nativo: `showModal()` es lo
  que da trampa de foco, Escape y foco restaurado sin escribirlos),
  `ProveedorTema` y `ToggleTema` (el tema claro/oscuro), `CompactarCabecera`
  (no dibuja nada: marca el `<html>` cuando la página bajó, para que la cabecera
  fija se achique sin volver cliente al `Header`), `SostenerLecturaAlGirar`
  (tampoco dibuja: al girar el celular devuelve a la pantalla lo que se estaba
  leyendo, porque el navegador conserva los píxeles de scroll y no el contenido),
  más todo `/admin`.
  **El buscador anda sin JS**: es un `<form method="get">` adentro de un
  `<details>`, y `BuscadorHeader` es cliente sólo por dos cortesías que
  `<details>` no trae —el foco al campo y el cierre con Escape—, las dos
  degradables a nada.
- Todas las queries en `lib/supabase/queries/*`. Nunca inline en un componente.
- Todo posteo pasa por `lib/social/*` y se registra en `social_posts` (un row por red por nota).
- Idempotencia: chequear `social_posts (nota_id, platform)` antes de postear.
- `SUPABASE_SERVICE_ROLE_KEY` y tokens de redes: SOLO server (`lib/supabase/admin.ts`).

## Code Organization Rules

1. Un componente por archivo. Máx 300 líneas; si crece, extraer subcomponentes.
2. Path alias `@/` para `src/`.
3. Sin barrel exports; importar del archivo fuente.
4. Componentes específicos de una página, junto a su page.
5. **Todo contenedor con `overflow-x-auto` que adentro tenga un `.sr-only` va
   con `relative`.** `.sr-only` es `position: absolute` y sin ancestro
   posicionado se mide contra el documento: el scroll no lo contiene y la
   página entera se estira sin que se note en una captura. Es la tercera cara
   del mismo bug de scroll horizontal; medirlo con
   `documentElement.scrollWidth` **y** `body.scrollWidth`.
6. **Los iconos salen de `lucide-react`.** Nada de SVG dibujado a mano salvo que
   lucide no tenga el glifo — hoy la única excepción es la pelota de fútbol, que
   no existe en la biblioteca (ver `IconoEvento.tsx`). Colorearlos con las
   utilidades del tema (`stroke-danger`, `fill-card-yellow`), no con atributos SVG:
   la clase le gana al atributo y el token se redefine solo en tema oscuro.

## Design System

**Diario digital sobrio: crema, tinta y dorado, con modo claro y oscuro.** Los
valores viven como variables CSS en `src/app/globals.css` (`:root` para el claro,
`[data-theme='dark']` para el oscuro) y `@theme inline` las mapea 1:1 a
utilidades de Tailwind: `bg-bg`, `text-text-muted`, `border-border-strong`. Los
componentes usan siempre esas utilidades y **nunca un color fijo**. La paleta
por omisión de Tailwind está apagada (`--color-*: initial`): `text-white` o
`bg-green-900` no generan CSS.

- Tokens por función, no por color: `bg`, `bg-elevated` (tarjetas),
  `bg-muted` (avisos), `text`, `text-soft` (copetes), `text-muted`, `border`,
  `border-strong` (filete bajo los títulos de sección), `border-control`
  (límite de inputs y botones, 3:1), `accent` (dorado de filetes y fondos de
  botón), `accent-text` (dorado para texto y links), `accent-contrast` (texto
  sobre dorado), `score-bg`/`score-text` (marcador), `danger` (sólo tarjeta
  roja y errores), `card-yellow`, `overlay`.
- **Detalles y acentos van en gris y dorado.** El rojo queda para la tarjeta
  roja y los errores del admin; un resultado se pinta dorado (victoria), gris
  (empate) o tinta (derrota).
- **`accent` nunca es texto sobre crema** (2.68:1). Texto, links y el
  outline de foco van en `accent-text`.
- **Bloques oscuros** —cabecera, ticker, pie, nota de tapa, "El Plantel",
  cabecera de jugadora— usan `block-bg`/`block-text`/`block-accent` (la
  cabecera, sus alias `header-bg`/`header-text`). Son oscuros en los dos
  temas, así que su texto no depende del tema. `block-border` los separa de la
  página en oscuro.
- **Seleccionado y botón primario** van invertidos: `bg-text text-bg`. En
  oscuro un bloque `#181818` sobre `#0E0E0E` no se ve como botón.
- El tema lo maneja `next-themes` (`ProveedorTema`): sigue al sistema hasta
  que alguien toca `ToggleTema`, y la elección queda en `localStorage`
  (`tema`). Sin JS manda el media query. `oscuro:` es la variante para lo que
  cambia de forma entre temas (el icono sol/luna), no para colores.
- Los colores que JS necesita como valor (imagen OG, `theme-color`) están en
  `src/lib/colores.ts`, atados a `globals.css` por `colores.test.ts`.
- Titulares: Archivo · Cuerpo: Source Serif 4 · Datos: IBM Plex Mono.
  Los bocetos usan JetBrains Mono para los datos; **la decisión no está tomada**
  y hasta que lo esté vale IBM Plex, que es la del blueprint y la que está
  cargada con `next/font`.
- **`.marca`** es la marca del sitio: Archivo 900 con `font-variation-settings:
  'wdth' 110` —el eje expandido del blueprint— en caja mixta.
- **`.titular`** es el titular deportivo: caja alta, tracking −0.02em, peso 800.
  La fuente sigue siendo Archivo: el mockup oscuro usaba Barlow Condensed y se
  descartó por la misma razón que el blueprint descartó Oswald.
- `.meta` son las badges (13px, 700, uppercase, 0.08em). `.tarjeta` y `.franja`
  son los dos fondos heredados del rediseño.
- Cuerpo 18/19px, line-height 1.7, **máx 68ch** (clase `.prose-nota`). **El
  rediseño no toca el cuerpo de la nota**: entra en chrome, portada, listados y
  componentes.
- **Los títulos del cuerpo siempre miden más que el cuerpo**: `h2` 22/28px con
  filete `border-strong`, `h3` 20/22px, y `h4` como volanta (caja alta, 0.95rem). El `h3`
  medía 18px —menos que el cuerpo en desktop— hasta que se miró `/demo/nota`.
- Radius 2–4px (tarjetas 8px). Espaciado base 4px. Mobile-first a 375px. Áreas
  táctiles 44px (clase `.tactil`)
- **Todo color nuevo se verifica a AA antes de entrar**, con la fórmula de WCAG
  y no a ojo, en los dos temas. Los ratios de cada par están comentados junto
  al token en `globals.css`.

## Reglas No Negociables

1. TypeScript strict, prohibido `any`.
2. Ningún dato deportivo se escribe a mano dentro del texto de una nota. Va a la base.
3. La medida de lectura de las notas es 68ch. No negociable — es el arreglo de mayor impacto.
4. `alt` de imagen es requerido, validado con Zod y con CHECK en la base.
5. Todo posteo a redes es idempotente vía `social_posts (nota_id, platform)`.
6. Instagram exige `image_url` HTTPS pública → siempre URL del bucket, nunca un blob local.
7. Secrets sólo server-side. RLS habilitado en todas las tablas.
8. Toda URL vieja de WordPress redirige 301. No romper links.
9. Todo string en español, `lang="es-AR"`.
10. No commitear `.env*`.
