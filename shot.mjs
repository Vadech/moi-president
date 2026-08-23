import { chromium } from 'playwright'
const b = await chromium.launch()
for (const [name, w, h] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })
  await p.goto('http://localhost:4321/', { waitUntil: 'networkidle' })
  await p.waitForTimeout(1300)
  await p.screenshot({ path: `shot-${name}.png`, fullPage: name === 'mobile' })
  // Vérifie qu'aucun débordement horizontal ne subsiste.
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  console.log(name, `${w}px — débordement horizontal: ${overflow}px`)
  await p.close()
}
await b.close()
