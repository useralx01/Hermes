import { createServer, type Server } from 'node:http'

import { expect, test } from './test'
import {
  type PackagedMockBackendFixture,
  packagedBinaryExists,
  setupPackagedMockBackend,
  waitForAppReady,
} from './fixtures'

let fixture: PackagedMockBackendFixture | null = null
let server: Server | null = null
let pageUrl = ''
let agentSubmission = ''

test.beforeAll(async () => {
  test.skip(!packagedBinaryExists(), 'Run npm run pack before packaged-browser verification')

  server = createServer((request, response) => {
    const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (requestUrl.pathname === '/complete') {
      agentSubmission = requestUrl.searchParams.get('value') ?? ''
      response.writeHead(204)
      response.end()
      return
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(`<!doctype html>
      <label>Value <input id="value" /></label>
      <button id="apply">Apply</button>
      <output id="state">idle</output>
      <script>
        window.__trusted = { pointer: false, keyboard: false }
        const input = document.querySelector('#value')
        input.addEventListener('keydown', event => { window.__trusted.keyboard ||= event.isTrusted })
        document.querySelector('#apply').addEventListener('pointerdown', event => {
          window.__trusted.pointer ||= event.isTrusted
        })
        document.querySelector('#apply').addEventListener('click', () => {
          document.querySelector('#state').textContent = input.value
          localStorage.setItem('hermes-e2e-state', input.value)
          fetch('/complete?value=' + encodeURIComponent(input.value))
        })
        const saved = localStorage.getItem('hermes-e2e-state')
        if (saved) document.querySelector('#state').textContent = saved
      </script>`)
  })

  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject)
    server!.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Fixture did not get a TCP port')

  pageUrl = `http://127.0.0.1:${address.port}`
  fixture = await setupPackagedMockBackend({
    extraConfig: 'browser:\n  backend: "off"\n  allow_private_urls: true',
    mockServer: { browserLoopUrl: pageUrl },
  })
  await waitForAppReady(fixture, 120_000)
})

test.afterAll(async () => {
  await fixture?.cleanup()
  fixture = null
  await new Promise<void>(resolve => server?.close(() => resolve()) ?? resolve())
  server = null
})

async function hasFixtureGuest(app: PackagedMockBackendFixture['app']): Promise<boolean> {
  return app.evaluate(({ webContents }, expectedUrl) =>
    webContents
      .getAllWebContents()
      .some(contents => contents.getType() === 'webview' && contents.getURL().startsWith(expectedUrl)), pageUrl)
}

test('packaged browser survives pane close/reopen and restores its isolated persistent state', async () => {
  const { app, page } = fixture!

  await page.keyboard.press('Control+Shift+L')
  const address = page.getByRole('textbox', { name: 'Address' })
  await expect(address).toBeVisible()
  await address.fill(pageUrl)
  await address.press('Enter')

  await expect.poll(async () => hasFixtureGuest(app)).toBe(true)

  const acted = await app.evaluate(async ({ webContents }, expectedUrl) => {
    const guest = webContents.getAllWebContents().find(
      contents => contents.getType() === 'webview' && contents.getURL().startsWith(expectedUrl),
    )
    if (!guest) return { state: 'missing', pointer: false, keyboard: false }

    const points = await guest.executeJavaScript(`(() => {
      const center = selector => {
        const rect = document.querySelector(selector).getBoundingClientRect()
        return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
      }
      return { input: center('#value'), button: center('#apply') }
    })()`)

    guest.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...points.input })
    guest.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...points.input })
    for (const key of 'persisted') {
      guest.sendInputEvent({ type: 'keyDown', keyCode: key })
      guest.sendInputEvent({ type: 'char', keyCode: key })
      guest.sendInputEvent({ type: 'keyUp', keyCode: key })
    }
    guest.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...points.button })
    guest.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...points.button })

    await new Promise(resolve => setTimeout(resolve, 100))
    return guest.executeJavaScript(`({
      state: document.querySelector('#state').textContent,
      pointer: window.__trusted.pointer,
      keyboard: window.__trusted.keyboard
    })`)
  }, pageUrl)

  expect(acted).toEqual({ state: 'persisted', pointer: true, keyboard: true })

  await page.getByRole('button', { name: 'Close preview pane' }).click()
  await expect(address).not.toBeVisible()
  await expect.poll(async () => hasFixtureGuest(app)).toBe(false)

  await page.keyboard.press('Control+Shift+L')
  const reopenedAddress = page.getByRole('textbox', { name: 'Address' })
  await expect(reopenedAddress).toBeVisible()
  await reopenedAddress.fill(pageUrl)
  await reopenedAddress.press('Enter')
  await expect.poll(async () => hasFixtureGuest(app)).toBe(true)

  const recovered = await app.evaluate(({ webContents }, expectedUrl) => {
    const guest = webContents.getAllWebContents().find(
      contents => contents.getType() === 'webview' && contents.getURL().startsWith(expectedUrl),
    )
    return guest?.executeJavaScript(`({
      state: document.querySelector('#state').textContent,
      stored: localStorage.getItem('hermes-e2e-state')
    })`)
  }, pageUrl)

  expect(await recovered).toEqual({ state: 'persisted', stored: 'persisted' })
})

test('packaged harness completes a real browser tool loop and returns a verified final result', async () => {
  const page = fixture!.page
  agentSubmission = ''
  const composer = page.locator('[contenteditable="true"]').first()
  await composer.waitFor({ state: 'visible', timeout: 15_000 })
  await composer.click()
  await composer.type('E2E_BROWSER_LOOP complete the controlled browser task', { delay: 2 })
  await page.keyboard.press('Enter')

  await expect.poll(() => agentSubmission, { timeout: 90_000 }).toBe('verified')
  await page.waitForFunction(
    () => (document.body.textContent ?? '').includes('Browser task complete: the controlled page reports verified.'),
    undefined,
    { timeout: 90_000 },
  )

  expect(fixture!.mock.receivedPrompts).toContain('E2E_BROWSER_LOOP complete the controlled browser task')
})
