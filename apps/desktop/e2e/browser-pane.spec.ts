import { createServer, type Server } from 'node:http'
import type { WebContents } from 'electron'

import { expect, test } from './test'
import { type MockBackendFixture, setupMockBackend, waitForAppReady } from './fixtures'

let fixture: MockBackendFixture | null = null
let server: Server | null = null
let pageUrl = ''

test.beforeAll(async () => {
  server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(`<!doctype html>
      <button id="advance" onclick="document.querySelector('#state').textContent = 'changed'">Advance</button>
      <output id="state">idle</output>`)
  })

  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject)
    server!.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()

  if (!address || typeof address === 'string') {
    throw new Error('Browser-pane fixture did not get a TCP port')
  }

  pageUrl = `http://127.0.0.1:${address.port}`
  fixture = await setupMockBackend()
  await waitForAppReady(fixture, 120_000)
})

test.afterAll(async () => {
  await fixture?.cleanup()
  fixture = null
  await new Promise<void>(resolve => server?.close(() => resolve()) ?? resolve())
  server = null
})

test('built in-app browser navigates, accepts trusted input, and reads back the result', async () => {
  const { app, page } = fixture!

  await page.keyboard.press('Control+Shift+L')
  const address = page.getByRole('textbox', { name: 'Address' })

  await expect(address).toBeVisible()
  await address.fill(pageUrl)
  await address.press('Enter')

  await expect
    .poll(() =>
      app.evaluate(({ webContents }, expectedUrl) =>
        webContents
          .getAllWebContents()
          .some((contents: WebContents) => contents.getType() === 'webview' && contents.getURL().startsWith(expectedUrl)),
      pageUrl)
    )
    .toBe(true)

  const acted = await app.evaluate(async ({ webContents }, expectedUrl) => {
    const guest = webContents
      .getAllWebContents()
      .find((contents: WebContents) => contents.getType() === 'webview' && contents.getURL().startsWith(expectedUrl))

    if (!guest) {
      return { state: 'missing', trusted: false }
    }

    const point = await guest.executeJavaScript(`(() => {
      const button = document.querySelector('#advance')
      const rect = button.getBoundingClientRect()
      window.__inputTrusted = false
      button.addEventListener('pointerdown', event => { window.__inputTrusted = event.isTrusted }, { once: true })
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
    })()`)

    guest.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, x: point.x, y: point.y })
    guest.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: point.x, y: point.y })

    await new Promise(resolve => setTimeout(resolve, 100))

    return guest.executeJavaScript(`({
      state: document.querySelector('#state').textContent,
      trusted: window.__inputTrusted === true
    })`)
  }, pageUrl)

  expect(acted).toEqual({ state: 'changed', trusted: true })
})
