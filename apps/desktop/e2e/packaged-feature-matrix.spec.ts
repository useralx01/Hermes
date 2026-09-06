import * as fs from 'node:fs'
import * as path from 'node:path'

import { expect, test } from './test'
import {
  type PackagedMockBackendFixture,
  setupPackagedMockBackend,
  waitForAppReady,
} from './fixtures'

let fixture: PackagedMockBackendFixture | null = null

test.beforeAll(async () => {
  fixture = await setupPackagedMockBackend()
  await waitForAppReady(fixture, 120_000)
})

test.afterAll(async () => {
  await fixture?.cleanup()
  fixture = null
})

async function openRoute(route: string): Promise<string> {
  const page = fixture!.page
  const setRoute = () =>
    page.evaluate((target) => {
      window.location.hash = `#${target}`
    }, route)
  await setRoute()
  await page.waitForTimeout(750)
  // A just-completed streamed turn can publish its durable session route a
  // moment after navigation. Re-apply an explicit workspace destination once
  // that one-shot canonicalization has settled.
  if (route !== '/' && new URL(page.url()).hash !== `#${route}`) {
    await setRoute()
    await page.waitForTimeout(750)
  }
  await expect(page.locator('#root')).toHaveCount(1)
  await expect(page.locator('[role="alert"]')).toHaveCount(0)
  const hash = new URL(page.url()).hash
  // Once chat has created a durable session, the root route is canonically
  // redirected back to that active session. Both hashes represent the same
  // mounted workspace shell used by the tab/pane assertions below.
  if (route === '/') {
    expect(hash).toMatch(/^#\/(?:[^/]+)?$/)
  } else {
    expect(hash).toBe(`#${route}`)
  }
  return (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim()
}

test.describe('deployed package feature matrix with isolated real gateway', () => {
  test('chat creates a durable session and streams a provider response', async () => {
    const page = fixture!.page
    const composer = page.locator('[contenteditable="true"]').first()
    await composer.click()
    await composer.type('PACKAGED_MATRIX_CHAT', { delay: 5 })
    await page.keyboard.press('Enter')
    await expect(page.getByText('PACKAGED_MATRIX_CHAT')).toBeVisible({ timeout: 20_000 })
    await page.waitForFunction(
      () => (document.body.textContent ?? '').includes('mock inference server'),
      undefined,
      { timeout: 60_000 },
    )
    expect(new URL(page.url()).hash).toMatch(/^#\/.+/)
  })

  test('model selector exposes the configured model', async () => {
    const page = fixture!.page
    await openRoute('/')
    const modelButton = page.locator('button[aria-label*="model" i]').first()
    await expect(modelButton).toBeVisible()
    await modelButton.click()
    await expect(page.getByRole('menu', { name: 'Model · mock: mock-model' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /Mock Model/ })).toBeVisible()
    await page.keyboard.press('Escape')
  })

  test('attachment picker accepts and removes an isolated file', async () => {
    const page = fixture!.page
    await openRoute('/')
    const filePath = path.join(fixture!.sandbox.root, 'matrix-attachment.txt')
    fs.writeFileSync(filePath, 'isolated packaged attachment', 'utf8')

    // Exercise the same OS-drop attachment pipeline without opening a native
    // dialog that Playwright cannot safely automate on the user's desktop.
    await page.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.dataset.e2eAttachment = 'true'
      input.hidden = true
      document.body.append(input)
    })
    const input = page.locator('input[data-e2e-attachment="true"]')
    await input.setInputFiles(filePath)
    const transfer = await input.evaluateHandle((node: HTMLInputElement) => {
      const data = new DataTransfer()
      if (node.files?.[0]) data.items.add(node.files[0])
      return data
    })
    await page.locator('[data-slot="composer-bounds"]').dispatchEvent('drop', { dataTransfer: transfer })
    await expect(page.getByText('matrix-attachment.txt', { exact: false }).first()).toBeVisible()
    const remove = page.locator('button[aria-label*="Remove" i]').first()
    await expect(remove).toBeVisible()
    await remove.click()
    await expect(page.getByText('matrix-attachment.txt', { exact: false })).toHaveCount(0)
  })

  for (const item of [
    { route: '/skills?tab=skills', words: ['Capabilities', 'Skills'] },
    { route: '/skills?tab=toolsets', words: ['Capabilities', 'Toolsets'] },
    { route: '/skills?tab=mcp', words: ['Capabilities', 'MCP'] },
    { route: '/messaging', words: ['Messaging'] },
    { route: '/artifacts', words: ['Artifacts'] },
    { route: '/cron', words: ['Scheduled'] },
    { route: '/kanban', words: ['Kanban'] },
    { route: '/profiles', words: ['Profiles'] },
    { route: '/agents', words: ['Agents'] },
    { route: '/starmap', words: ['Nothing learned', 'memory'] },
    { route: '/obsidian', words: ['Obsidian'] },
    { route: '/command-center?section=system', words: ['Command', 'System'] },
    { route: '/settings?tab=gateway', words: ['Gateway Connection'] },
  ]) {
    test(`${item.route} mounts truthful non-crashing content`, async () => {
      const text = await openRoute(item.route)
      expect(
        item.words.some((word) => text.toLocaleLowerCase().includes(word.toLocaleLowerCase())),
        `${item.route} did not expose any expected label. Body: ${text.slice(0, 500)}`,
      ).toBe(true)
    })
  }

  test('Systems status performs fresh backend readback and labels payment honestly', async () => {
    const page = fixture!.page
    await openRoute('/')
    await page.getByRole('tab', { name: 'Systems' }).click()
    await expect(page.getByText('Payment guide unavailable')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Check all' }).click()
    await expect(page.getByRole('button', { name: 'Check all' })).toBeEnabled({ timeout: 30_000 })
    const repairButton = page.getByRole('button', { name: /No known problems|Fix problems/ })
    await repairButton.click()
    await expect(repairButton).toBeEnabled({ timeout: 30_000 })
    const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim()
    expect(text).toMatch(/Browser/i)
    expect(text).toMatch(/Computer/i)
    expect(text).toMatch(/PocketLM/i)
    expect(text).toMatch(/Payment guide unavailable/i)
    expect(text).toMatch(/Windows/i)
  })

  test('Bots pane creates an isolated agent and reads it back from disk', async () => {
    const page = fixture!.page
    const text = await openRoute('/')
    expect(text).toMatch(/Bots/i)
    await page.getByRole('tab', { name: 'Bots' }).click()
    const newButton = page.getByRole('button', { name: /New/i }).first()
    await expect(newButton).toBeVisible()
    await newButton.click()
    await page.getByRole('menuitem', { name: 'New Agent' }).click()
    await expect(page.getByText('New Agent', { exact: false }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Create/i })).toBeVisible()
    await expect(page.getByText('Advanced', { exact: false })).toBeVisible()
    await page.getByPlaceholder('inbox-triage').fill('matrix-bot')
    await page.getByRole('button', { name: 'Create Agent' }).click()
    await expect(page.getByText('matrix-bot', { exact: false }).first()).toBeVisible({ timeout: 30_000 })
    await expect.poll(() => fs.existsSync(path.join(fixture!.sandbox.hermesHome, 'profiles', 'matrix-bot'))).toBe(true)
  })

  test('sidebar navigation actions reach every exposed workspace page', async () => {
    const page = fixture!.page
    for (const item of [
      { name: 'Capabilities', route: '/skills' },
      { name: 'Messaging', route: '/messaging' },
      { name: 'Artifacts', route: '/artifacts' },
      { name: 'Scheduled jobs', route: '/cron' },
      { name: 'Kanban', route: '/kanban' },
    ]) {
      await openRoute('/')
      await page.getByRole('tab', { name: 'sessions' }).click()
      await page.getByRole('button', { name: item.name, exact: true }).click()
      await expect.poll(() => new URL(page.url()).hash).toContain(`#${item.route}`)
      await expect(page.locator('[role="alert"]')).toHaveCount(0)
    }
  })

  test('Obsidian pane really closes and reopens', async () => {
    const page = fixture!.page
    const vault = path.join(fixture!.sandbox.root, 'vault')
    const note = path.join(vault, 'Matrix.md')
    fs.mkdirSync(vault, { recursive: true })
    fs.writeFileSync(note, '# Matrix\n\noriginal', 'utf8')
    await page.evaluate((vaultPath) => {
      window.localStorage.setItem('hermes.desktop.obsidian.vault', vaultPath)
    }, vault)

    await openRoute('/obsidian')
    const editor = page.getByRole('textbox', { name: 'Obsidian note editor' })
    await expect(editor).toHaveValue(/original/, { timeout: 15_000 })
    await editor.fill('# Matrix\n\nupdated')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(() => fs.readFileSync(note, 'utf8')).toContain('updated')

    await openRoute('/')
    await page.getByRole('tab', { name: /Obsidian/ }).click()
    await expect(page.getByText(/vault|markdown|Choose folder|No folder/i).first()).toBeVisible()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('tab', { name: /Obsidian/ })).toHaveCount(0)
    await openRoute('/obsidian')
    await expect(page.getByRole('textbox', { name: 'Obsidian note editor' })).toHaveValue(/updated/)
  })

  test('Missions pane exposes its real board action without creating a task', async () => {
    const page = fixture!.page
    await openRoute('/')
    await page.getByRole('tab', { name: 'Missions' }).click()
    await expect(page.getByRole('region', { name: 'Missions' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'New task' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open mission board' })).toBeVisible()
  })

  test('Kanban creates an isolated task and reads it back after remount', async () => {
    const page = fixture!.page
    await openRoute('/kanban')
    const boardHeader = page.getByRole('heading', { name: 'Kanban' }).locator('..')
    await boardHeader.getByRole('button', { name: 'New task', exact: true }).click()
    await page.getByPlaceholder(/Rough idea|Title/).fill('PACKAGED_MATRIX_TASK')
    await page.getByRole('button', { name: 'Create task' }).click()
    await expect(page.getByText('PACKAGED_MATRIX_TASK', { exact: true }).first()).toBeVisible({ timeout: 20_000 })
    await openRoute('/')
    await openRoute('/kanban')
    await expect(page.getByText('PACKAGED_MATRIX_TASK', { exact: true }).first()).toBeVisible()
  })

  test('Scheduled jobs creates an isolated future job and reads it back', async () => {
    const page = fixture!.page
    await openRoute('/cron')
    await page.getByRole('button', { name: 'New cron' }).first().click()
    await page.getByPlaceholder('Morning briefing').fill('PACKAGED_MATRIX_CRON')
    await page.getByPlaceholder(/Summarize my unread/).fill('Return MATRIX_CRON_OK')
    await page.getByRole('button', { name: 'Create cron' }).click()
    await expect(page.getByRole('button', { name: 'PACKAGED_MATRIX_CRON' })).toBeVisible({ timeout: 20_000 })
    await openRoute('/')
    await openRoute('/cron')
    await expect(page.getByRole('button', { name: 'PACKAGED_MATRIX_CRON' })).toBeVisible()
  })

  test('registered local gateway Test action returns a fresh result', async () => {
    const page = fixture!.page
    await openRoute('/settings?tab=gateway')
    const testButton = page.getByRole('button', { name: 'Test', exact: true }).first()
    await testButton.click()
    // Match the connection-test toast itself. A broad first() match can select
    // the shell's hidden background "Ready" status instead of this result.
    await expect(page.getByText('Reachable', { exact: true })).toBeVisible({ timeout: 30_000 })
  })
})
