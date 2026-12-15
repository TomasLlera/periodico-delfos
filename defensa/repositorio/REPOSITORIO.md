# El repositorio: estructura, cómo se corre y cómo se publica

> Al 12/12/2026, `main @ bc0c582`. Repositorio: `github.com/TomasLlera/periodico-delfos`.
> Sitio: `https://periodico-delfos.vercel.app`.

## Estructura

```
src/
  app/          rutas públicas (nota, partido, jugadora, plantel, temporada,
                fixture, dorsales, buscar, cronicas, analisis…), /admin (panel)
                y /api (notas, publicaciones, auth/login, inngest)
  components/   por dominio: layout, partido, portada, listado, jugadora,
                plantel, temporada, dorsales, content, admin
  lib/          lógica pura con sus tests (*.test.ts), y supabase/queries,
                social/ (posteo a redes), inngest/, tiptap/, migracion/, entidades/
  actions/      Server Actions del panel
supabase/migrations/   el esquema, 0001 a 0020, con RLS en todas las tablas
e2e/                   Playwright: estados, seo, accesibilidad, medidas, panel…
scripts/               migración de WordPress, redirecciones 301, usuario de
                       prueba del panel, medición de complejidad
postman/               colección de la API (13 requests)
evidencias/            salidas de curl de la clase 8 (EV-HTTP-2026-11-12)
.github/workflows/ci.yml
```

Stack: Next.js 15 (App Router, fijado en 15 a propósito) · TypeScript strict ·
Tailwind v4 · Supabase (Postgres, Auth, Storage, RLS) · TipTap · Inngest · Vercel.

## Cómo se corre

```bash
pnpm install
cp .env.example .env.local     # completar: sin esto no hay base
pnpm dev                       # http://localhost:3000
```

| Comando | Qué hace |
|---|---|
| `pnpm test` | Unitarias (Vitest) |
| `pnpm lint` · `pnpm exec tsc --noEmit` | Lint y tipos |
| `pnpm complejidad` | Complejidad ciclomática; falla si una función pasa de 25 |
| `pnpm build` | Build de producción |
| `pnpm test:e2e` | Playwright; levanta `next start` en el 3100 |

`.env.example` lista las variables **sin valores**: Supabase, Inngest, Meta y X
(redes), Vercel y las URLs públicas de las redes del medio. `.env.local` nunca
se commitea (regla 10 del proyecto, `.gitignore`).

## Cómo se publica

Dos piezas independientes:

**Vercel (integración con GitHub).** Cada push a `main` genera un deploy de
**Production**; cada push a otra rama, un deploy de **Preview** con su propia
URL. Lo hace el bot de Vercel: no hay paso manual ni token en el repo. Región
`gru1` (San Pablo), en `vercel.json`, que además lleva las redirecciones 301 de
las URLs viejas de WordPress.

**GitHub Actions (`ci.yml`).** Corre en cada pull request y en cada push a
`main`, con dos jobs:

- `verificar`: lint, tipos, unitarias, complejidad y build. No necesita
  secrets.
- `estados`: hace el build, levanta el servidor y corre el proyecto `estados`
  de Playwright, que afirma sobre los códigos HTTP reales (404, 401, 400…). Usa
  secrets de Supabase y `SOCIAL_DRY_RUN=true`, para que una corrida de CI nunca
  postee a redes.

**Lo que conviene saber decir.** El CI **no frena el deploy**: son dos sistemas
que reaccionan al mismo push. Pasó del 12 al 13/11, cuando `66e852b`, `c016bb8`
y `2499b7d` llegaron a producción con el job `estados` en rojo (DEF-15). Para
que el CI sea una puerta de verdad hace falta proteger `main` en GitHub (exigir
los checks antes del merge) y entrar sólo por pull request, o configurar Vercel
para que espere los checks.

Las variables de producción viven en el panel de Vercel, no en el repo.
`/api/inngest` sigue respondiendo 500 (verificado el 12/12): es DEF-09, y la
causa registrada es que falta `INNGEST_SIGNING_KEY` en Vercel.
