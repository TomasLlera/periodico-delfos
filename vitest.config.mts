import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    // Vitest no lee los `paths` del tsconfig.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Vercel corre en UTC y una máquina de acá en -03:00: con el huso de la
    // máquina, un test de fechas puede pasar en una y fallar en la otra
    // (DEF-20). Toda la suite corre en UTC, como producción y como el CI.
    env: { TZ: 'UTC' },
  },
})
