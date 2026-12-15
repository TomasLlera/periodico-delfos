# Carpeta de respaldo — defensa final de Periódico Delfos

> Armada el 12/12/2026 sobre `main @ bc0c582`. Cada documento dice con qué
> comando o fuente se obtuvo. Si la mesa pregunta algo que no está acá, la
> respuesta honesta es "no lo medimos".

## testing/

| Documento | Qué es | Pregunta de la mesa |
|---|---|---|
| `testing/REPORTE_PRUEBAS.md` | El informe de pruebas con DEF-01 a DEF-20, severidad, prioridad, estado y evidencia, más la equivalencia con los issues de GitHub (§4.1). Copia de `REPORTE_PRUEBAS.md` de la raíz al 12/12 | *¿Qué defectos encontraron, cuáles siguen abiertos y por qué?* · *¿Cumplen el criterio de salida?* |
| `testing/ESTRATEGIA.md` | Niveles de prueba, herramientas, qué quedó afuera y con qué riesgo | *¿Cuál fue la estrategia?* · *¿Por qué no probaron carga, Safari o el posteo real?* |
| `testing/evidencias/EV-HTTP-2026-11-12.txt` y `.json` | Salida de `curl` y de las pruebas de las rutas de API con códigos HTTP reales (clase 8) | *¿Cómo saben que la API devuelve el código correcto?* · *Muéstrenme un 401 y un 409* |
| `testing/evidencias/EV-PW-2026-12-12.txt` | Corrida de Playwright contra producción el 12/12: 160 pasan, 6 se saltean, 0 fallan. Explica por qué esos proyectos y por qué sin credenciales | *¿Las E2E corren de verdad?* · *¿Contra qué versión?* |

## metricas/

| Documento | Qué es | Pregunta de la mesa |
|---|---|---|
| `metricas/METRICAS-2026-12-12.md` | Tests, cobertura, complejidad y duplicación medidos hoy, con el comando de cada uno y la comparación con lo informado antes (no cambió nada) | *¿Cuánta cobertura tienen?* · *¿Es mantenible el código?* · *¿Cómo lo reproduzco?* |
| `metricas/salidas/` | La salida cruda de cada herramienta | *¿De dónde sale ese número?* |

## bitacora/

| Documento | Qué es | Pregunta de la mesa |
|---|---|---|
| `bitacora/BITACORA.md` | Commits por semana y por autor, pull requests (autor, fecha, quién mergeó) e issues con su estado. Generado desde `git log` y la API de GitHub | *¿Cómo trabajaron en equipo?* · *¿Quién revisó los cambios?* · *¿El trabajo fue constante o de último momento?* |
| `bitacora/generar-bitacora.mjs` | El script que la arma. `node defensa/bitacora/generar-bitacora.mjs` la regenera | *¿Esto lo escribieron a mano?* |

## cliente/

| Documento | Qué es | Pregunta de la mesa |
|---|---|---|
| `cliente/PENDIENTE.md` | Lugar reservado para el acta de conformidad firmada y la captura de WhatsApp del 19/10 (el posteo a redes como adicional). **Los agrega Tomás** | *¿El cliente aceptó el producto?* · *¿El posteo a redes estaba en el alcance?* |

## repositorio/

| Documento | Qué es | Pregunta de la mesa |
|---|---|---|
| `repositorio/REPOSITORIO.md` | Estructura del repo, cómo se corre, y cómo se publica (Vercel + GitHub Actions), incluido que hoy el CI no frena el deploy | *¿Cómo se despliega?* · *¿Qué pasa si el CI falla?* · *¿Cómo levanto el proyecto?* |

## Lo que esta carpeta no tiene, a propósito

- Ni `.env*`, ni credenciales, ni el usuario del panel.
- Ni la exportación XML de WordPress: trae los emails de los usuarios del sitio
  viejo. `*.WordPress.*.xml` está en `.gitignore` desde esta rama.
- Ni datos personales del cliente (dirección, CUIT, email personal).
