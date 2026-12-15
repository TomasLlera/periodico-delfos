# Estrategia de pruebas — Periódico Delfos

> Al 12/12/2026, sobre `main @ bc0c582`. Resume la sección 2 de las notas de
> defensa y `REPORTE_PRUEBAS.md` §2. Los números están medidos hoy (ver
> `../metricas/METRICAS-2026-12-12.md`).

**Tipo de sistema: web.** Tiene un sitio público renderizado en el servidor
(ISR), un panel de administración con sesión y una API REST propia
(`/api/notas`, `/api/publicaciones`, `/api/auth/login`). Cada parte se prueba en
un nivel distinto.

## Niveles

| Nivel | Herramienta | Qué cubre | Dónde |
|---|---|---|---|
| Unitarias | Vitest | Lógica pura: reglas de la nota y de las fechas, Zod, cálculos deportivos, migración de WordPress, texto para redes | `src/**/*.test.ts` (55 archivos, 883 casos) |
| Rutas de API | Vitest con Supabase simulado | Que cada ruta devuelva el código HTTP correcto (400/401/403/404/409/503/201) | `src/app/api/**/route.test.ts` |
| E2E | Playwright (Edge) | Público en 375/1280 px × claro/oscuro, accesibilidad, SEO, rendimiento en 4G, panel con login, códigos HTTP reales | `e2e/*.spec.ts`, `playwright.config.ts` |
| API manual | Postman (13 requests) + `curl` | Los casos de la clase 8 | `postman/periodico-delfos.postman_collection.json`; `evidencias/EV-HTTP-2026-11-12.txt` |
| Manuales | Planilla de casos | Exploratorias y de usabilidad | Fuera del repo (`docs/defensa/casos-de-prueba.xlsx`, sin versionar) |
| CI | GitHub Actions | `verificar` (lint, tipos, unitarias, complejidad, build) y `estados` (E2E de códigos HTTP) | `.github/workflows/ci.yml` |

## Qué quedó afuera y por qué

| Afuera | Por qué | Riesgo |
|---|---|---|
| Carga y estrés | Un solo autor y poco tráfico; Vercel escala solo | Bajo |
| Posteo real a redes | Es irreversible; se prueba en modo simulado (`SOCIAL_DRY_RUN`, `src/lib/social/redes.test.ts`). Además hoy no se puede por DEF-09 | **Alto**: la función que postea (`src/lib/inngest`) tiene 0 % de cobertura |
| Celular real y Safari | Sólo emulación con Chromium | Medio: ya pasó con el zoom de iOS (DEF-17, R-03) |
| Postman en CI (Newman) | La colección está en el repo pero no corre sola | Medio: R-01. Lo cubre en parte el job `estados` |
| Tests de componentes | `environment: 'node'`, sin DOM | Medio: lo cubre en parte el E2E |
| Server Actions (`publicarNota`, etc.) | Tocan Supabase e Inngest; no se armaron los mocks | **Alto**: es lo que más usa el cliente |
| Huso horario del servidor | Las unitarias corrían con el reloj de la máquina (hora argentina) | Se vio con DEF-20: ahora `src/lib/formato.test.ts` fija `TZ=UTC` como Vercel |

## Criterio de salida

*"Ningún defecto de prioridad alta abierto."* Al 12/12 **no se cumple**: siguen
abiertos DEF-01, DEF-09 y DEF-16 (ver `REPORTE_PRUEBAS.md` §4 y §4.1).
