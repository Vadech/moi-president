import type { NextConfig } from 'next'

/**
 * Export statique : le jeu n'a pas de serveur. Toutes les données sont figées
 * au moment de la construction, ce qui rend chaque version rejouable à
 * l'identique et déployable sur n'importe quel hébergeur de fichiers.
 */
const config: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
}

export default config
