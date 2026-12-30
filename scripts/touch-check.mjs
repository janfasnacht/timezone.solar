/**
 * Whether a finger can hit every control, measured rather than read off the CSS.
 *
 * Opens each screen and menu on emulated phones and a tablet and probes a 44 px
 * square around every control. A point that reaches something else means the
 * control is too small or its neighbor too close. Links inside a sentence are
 * exempt, as in WCAG 2.5.8.
 *
 *   npm i --no-save playwright && npx playwright install chromium
 *   npm run build && npm run touch:check
 *
 * Lint keeps new controls on the shared components; this finds the ones whose
 * areas overlap. Playwright is not a dependency, for the reasons in map-perf.mjs.
 */
import { spawn } from 'node:child_process'

const { chromium } = await import('playwright').catch(() => {
  console.error(
    'playwright is not installed. It is not a dependency of this repo:\n' +
      '  npm i --no-save playwright && npx playwright install chromium'
  )
  process.exit(1)
})

const PORT = '4184'
const BASE = process.env.TOUCH_BASE_URL ?? `http://localhost:${PORT}`

const SCREENS = [
  { name: 'phone', width: 393, height: 735 },
  { name: 'small phone', width: 320, height: 568 },
  { name: 'tablet', width: 820, height: 1100 },
]

const press = (name) => (page) => page.getByRole('button', { name }).first().tap()

const STATES = [
  { name: 'landing', url: '/' },
  { name: 'card', url: '/?q=portland to tokyo' },
  { name: 'another time', url: '/?q=3pm portland to tokyo tomorrow' },
  { name: 'typing a time', url: '/?q=3pm portland to tokyo tomorrow', act: press(/change the time$/) },
  { name: 'typing', url: '/?q=portland to tokyo', act: (page) => page.locator('input').first().tap() },
  { name: 'place menu', url: '/?q=portland to tokyo', act: press(/— change$/) },
  { name: 'share', url: '/?q=portland to tokyo', act: press('Share') },
  { name: 'settings', url: '/?q=portland to tokyo', act: press(/settings/i) },
  {
    name: 'city choices',
    url: '/?q=portland to tokyo',
    act: async (page) => {
      await press(/settings/i)(page)
      await page.getByLabel('Your city').fill('york')
    },
  },
  {
    name: 'recent searches',
    url: '/?q=portland to tokyo',
    act: async (page) => {
      await page.locator('input').first().tap()
      await page.keyboard.press('ArrowUp')
    },
  },
  { name: 'map', url: '/?view=map&q=3pm tijuana to beijing' },
  { name: 'map layers', url: '/?view=map&q=tijuana to beijing', act: press('Map layers') },
  { name: 'two menus', url: '/?q=3pm portland to york' },
  { name: 'suggestion', url: '/?q=chigaco' },
  { name: 'about', url: '/about' },
]

/** Runs in the page. Controls under an open panel are checked in the state without it. */
function probe() {
  // A pixel short of the edge, where the browser rounds, and less in the corners, which a pill has none of.
  const REACH = 21
  const CORNER = 15
  const POINTS = [
    [REACH, 0], [-REACH, 0], [0, REACH], [0, -REACH],
    [CORNER, CORNER], [CORNER, -CORNER], [-CORNER, CORNER], [-CORNER, -CORNER],
  ]
  const misses = []
  let count = 0
  const panel = document.querySelector('[data-panel]')
  const nameOf = (el) => (el.ariaLabel || el.innerText || el.placeholder || el.tagName).replace(/\n/g, ' ')
  for (const el of document.querySelectorAll('button, a[href], input, label')) {
    if (el.closest('[inert]') || (el.matches('a') && el.closest('p')) || (el.matches('input') && el.closest('label'))) continue
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const reaches = (px, py) => {
      const hit = document.elementFromPoint(px, py)
      return hit === el || el.contains(hit)
    }
    if (!reaches(x, y)) continue
    count++
    const missed = new Set()
    if (r.left < 0 || r.right > innerWidth) missed.add('past the edge of the screen')
    for (const [dx, dy] of POINTS) {
      if (reaches(x + dx, y + dy)) continue
      const at = document.elementFromPoint(x + dx, y + dy)
      // Half under an open panel: the state without the panel covers it.
      if (panel?.contains(at) && !panel.contains(el)) continue
      const other = at?.closest('button, a, input, label')
      missed.add(other ? nameOf(other) : 'nothing')
    }
    if (missed.size) {
      misses.push(`${nameOf(el)} (${Math.round(r.width)} × ${Math.round(r.height)}) reaches ${[...missed].join(', ')}`)
    }
  }
  return { count, misses }
}

async function serve() {
  const child = spawn('node_modules/.bin/vite', ['preview', '--port', PORT, '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'] })
  for (let tries = 0; tries < 80; tries++) {
    const up = await fetch(BASE + '/').then((res) => res.ok, () => false)
    if (up) return child
    await new Promise((r) => setTimeout(r, 250))
  }
  child.kill()
  throw new Error(`vite preview did not come up on port ${PORT}`)
}

const server = process.env.TOUCH_BASE_URL ? null : await serve()
const browser = await chromium.launch()
let failures = 0
try {
  for (const { name: screen, ...viewport } of SCREENS) {
    for (const { name, url, act } of STATES) {
      const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true })
      const page = await context.newPage()
      await page.goto(BASE + url, { waitUntil: 'networkidle' })
      await page.waitForTimeout(500)
      await act?.(page)
      await page.waitForTimeout(500)
      const { count, misses } = await page.evaluate(probe)
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      if (sideways) misses.push('the page scrolls sideways')
      failures += misses.length
      console.log(`${misses.length ? '✗' : '✓'} ${screen}, ${name}: ${count} controls`)
      for (const miss of misses) console.log(`    ${miss}`)
      if (process.env.TOUCH_SHOTS) await page.screenshot({ path: `${process.env.TOUCH_SHOTS}/${screen}-${name}.png`.replace(/ /g, '-') })
      await context.close()
    }
  }
} finally {
  await browser.close()
  server?.kill()
}
console.log(failures ? `\n${failures} controls are hard to hit` : '\nEvery control has its 44 px')
process.exit(failures ? 1 : 0)
