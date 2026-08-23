import type { Metadata } from 'next'
import { Archivo, Bodoni_Moda, DM_Mono } from 'next/font/google'
import './globals.css'

/** Titrage néoclassique : la tradition typographique de la République. */
const display = Bodoni_Moda({ subsets: ['latin'], variable: '--font-display', weight: ['400', '600', '700'] })
/** Interface : une grotesque lisible en petit corps et à forte densité. */
const sans = Archivo({ subsets: ['latin'], variable: '--font-sans', weight: ['400', '500', '600', '700'] })
/** Chiffres : chasse fixe, pour que les colonnes de montants s'alignent. */
const mono = DM_Mono({ subsets: ['latin'], variable: '--font-mono', weight: ['300', '400', '500'] })

export const metadata: Metadata = {
  title: 'Moi, Président — le budget de la France',
  description:
    'Équilibrez le budget des administrations publiques françaises à partir des données officielles. Chaque montant est traçable jusqu’à sa publication d’origine.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <div className="grain" aria-hidden="true" />
        {children}
      </body>
    </html>
  )
}
