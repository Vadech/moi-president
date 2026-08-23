import { defineConfig } from '@playwright/test'

/** Le jeu est un export statique : les tests visent le serveur de fichiers local. */
export default defineConfig({
  testDir: './tests',
  use: { baseURL: 'http://localhost:4321' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
})
