import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { test } from 'vitest'

import { startMaintenanceControlApi } from './maintenance-control-api'

test('maintenance API requires its bearer token and exposes state plus commands', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-maintenance-api-'))
  const descriptorPath = path.join(root, 'maintenance-api.json')
  const calls: unknown[] = []

  const api = await startMaintenanceControlApi({
    descriptorPath,
    getState: () => ({ boot: 'ready', windows: 1 }),
    runCommand: command => {
      calls.push(command)

      return { accepted: command.name }
    },
    token: 'test-token'
  })

  t.onTestFinished(async () => {
    await api.close()
    fs.rmSync(root, { force: true, recursive: true })
  })

  const baseUrl = `http://127.0.0.1:${api.port}`
  const unauthorized = await fetch(`${baseUrl}/v1/state`)

  assert.equal(unauthorized.status, 401)

  const headers = { authorization: 'Bearer test-token' }
  const state = await fetch(`${baseUrl}/v1/state`, { headers }).then(response => response.json())

  assert.deepEqual(state.state, { boot: 'ready', windows: 1 })

  const command = await fetch(`${baseUrl}/v1/command`, {
    body: JSON.stringify({ name: 'backend.restart', params: { reason: 'test' } }),
    headers: { ...headers, 'content-type': 'application/json' },
    method: 'POST'
  }).then(response => response.json())

  assert.deepEqual(command.result, { accepted: 'backend.restart' })
  assert.deepEqual(calls, [{ name: 'backend.restart', params: { reason: 'test' } }])

  const descriptor = JSON.parse(fs.readFileSync(descriptorPath, 'utf8'))

  assert.equal(descriptor.host, '127.0.0.1')
  assert.equal(descriptor.port, api.port)
  assert.equal(descriptor.token, 'test-token')
})

test('maintenance API rejects malformed commands', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-maintenance-api-invalid-'))

  const api = await startMaintenanceControlApi({
    descriptorPath: path.join(root, 'maintenance-api.json'),
    getState: () => ({}),
    runCommand: () => {
      throw new Error('should-not-run')
    },
    token: 'test-token'
  })

  t.onTestFinished(async () => {
    await api.close()
    fs.rmSync(root, { force: true, recursive: true })
  })

  const response = await fetch(`http://127.0.0.1:${api.port}/v1/command`, {
    body: JSON.stringify({ params: [] }),
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
    method: 'POST'
  })

  assert.equal(response.status, 400)
  assert.equal((await response.json()).error, 'invalid-command')
})
