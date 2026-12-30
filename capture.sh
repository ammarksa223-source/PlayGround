#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
: "${CAPTURE_URL:?Set CAPTURE_URL}" "${CAPTURE_DIR:?Set CAPTURE_DIR}"
mkdir -p "$CAPTURE_DIR"

/usr/bin/time -p node --input-type=module <<'EOF'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const runtime = join(process.env.HOME, '.local/share/omgithub-playwright')
const require = createRequire(join(runtime, 'package.json'))
const { chromium } = require('playwright')
const config = JSON.parse(readFileSync(join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json'), 'utf8'))
if (process.platform === 'linux') process.env.DISPLAY ||= ':' + readFileSync(join(runtime, 'display'), 'utf8').trim()

const url = process.env.CAPTURE_URL
const output = process.env.CAPTURE_DIR
mkdirSync(output, { recursive: true })

let browser
try {
  browser = await chromium.launch({ ...config.browser.launchOptions, timeout: 30000 })
  for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: name === 'mobile' })
    page.setDefaultTimeout(30000)
    const renderFailures = []
    page.on('pageerror', error => renderFailures.push(error.message))
    let response
    try {
      response = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 })
    } catch (error) {
      console.error(`Capture navigation failed: ${error.message}`)
      throw Object.assign(error, { exitCode: 75 })
    }
    if (!response?.ok()) {
      const status = response?.status() || 0
      throw Object.assign(new Error(`HTTP ${status} loading ${url}`), { exitCode: [0, 408, 429, 500, 502, 503, 504].includes(status) ? 75 : 1 })
    }
    await page.locator('body').waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(2500)
    const play = page.locator('#play')
    if (await play.isVisible().catch(() => false)) {
      await play.click({ timeout: 30000 }).catch(() => {})
      await page.waitForTimeout(1000)
    }
    await page.screenshot({ path: join(output, `final-${name}.png`), timeout: 30000 })
    if (renderFailures.length) throw new Error(`Rendering errors: ${renderFailures.join('; ')}`)
    await page.close()
  }
} catch (error) {
  console.error(error)
  process.exitCode = error.exitCode || 1
} finally {
  await browser?.close().catch(error => {
    console.error(error)
    process.exitCode ||= 75
  })
}
EOF
