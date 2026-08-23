'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Fait glisser une valeur affichée vers sa nouvelle cible.
 *
 * Les grands agrégats budgétaires sautent de plusieurs milliards au moindre
 * mouvement de curseur. Un saut instantané se lit mal : l'œil ne perçoit ni le
 * sens ni l'ampleur du changement. L'interpolation rend la variation
 * perceptible, ce qui est précisément l'objet du jeu.
 */
export function useTween(target: number, duration = 520): number {
  const [value, setValue] = useState(target)
  const from = useRef(target)
  const frame = useRef(0)

  useEffect(() => {
    // Respecte le réglage système : pas d'animation si l'utilisateur l'a désactivée.
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target)
      from.current = target
      return
    }

    const start = performance.now()
    const origin = from.current
    const travel = target - origin

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      // Décélération cubique : rapide au départ, posée à l'arrivée.
      const eased = 1 - Math.pow(1 - t, 3)
      setValue(origin + travel * eased)
      if (t < 1) frame.current = requestAnimationFrame(step)
      else from.current = target
    }

    frame.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame.current)
  }, [target, duration])

  return value
}
