import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const API_VERSION = 1
const MAX_BODY_BYTES = 64 * 1024

export interface MaintenanceCommand {
  name: string
  params?: Record<string, unknown>
}

export interface MaintenanceControlApiOptions {
  descriptorPath: string
  getState: () => unknown | Promise<unknown>
  log?: (message: string) => void
  runCommand: (command: MaintenanceCommand) => unknown | Promise<unknown>
  token?: string
}

export interface MaintenanceControlApi {
  close: () => Promise<void>
  descriptorPath: string
  port: number
  token: string
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = Buffer.from(JSON.stringify(body))

  res.writeHead(status, {
    'cache-control': 'no-store',
    'content-length': payload.length,
    'content-type': 'application/json; charset=utf-8'
  })
  res.end(payload)
}

function authorized(req: http.IncomingMessage, token: string): boolean {
  const header = String(req.headers.authorization || '')
  const supplied = header.startsWith('Bearer ') ? header.slice(7) : ''
  const expectedBytes = Buffer.from(token)
  const suppliedBytes = Buffer.from(supplied)

  return suppliedBytes.length === expectedBytes.length && crypto.timingSafeEqual(suppliedBytes, expectedBytes)
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0

  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)

    size += bytes.length

    if (size > MAX_BODY_BYTES) {
      throw new Error('request-body-too-large')
    }

    chunks.push(bytes)
  }

  if (chunks.length === 0) {
    return {}
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function validCommand(value: unknown): value is MaintenanceCommand {
  if (!value || typeof value !== 'object') {
    return false
  }

  const command = value as MaintenanceCommand

  return (
    typeof command.name === 'string' &&
    command.name.length > 0 &&
    command.name.length <= 80 &&
    (command.params === undefined ||
      (typeof command.params === 'object' && command.params !== null && !Array.isArray(command.params)))
  )
}

function writeDescriptor(filePath: string, descriptor: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const temporary = `${filePath}.${process.pid}.tmp`

  fs.writeFileSync(temporary, `${JSON.stringify(descriptor, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temporary, filePath)

  try {
    fs.chmodSync(filePath, 0o600)
  } catch {
    // Windows ACLs remain authoritative; chmod is best-effort there.
  }
}

function removeOwnedDescriptor(filePath: string, token: string): void {
  try {
    const current = JSON.parse(fs.readFileSync(filePath, 'utf8'))

    if (current?.pid === process.pid && current?.token === token) {
      fs.rmSync(filePath, { force: true })
    }
  } catch {
    // A missing, partial, or newer descriptor is not ours to remove.
  }
}

export async function startMaintenanceControlApi(
  options: MaintenanceControlApiOptions
): Promise<MaintenanceControlApi> {
  const token = options.token || crypto.randomBytes(32).toString('base64url')

  const server = http.createServer(async (req, res) => {
    try {
      if (!authorized(req, token)) {
        json(res, 401, { error: 'unauthorized', ok: false })

        return
      }

      const requestUrl = new URL(req.url || '/', 'http://127.0.0.1')

      if (req.method === 'GET' && requestUrl.pathname === '/v1/health') {
        json(res, 200, { apiVersion: API_VERSION, ok: true, pid: process.pid, uptimeMs: Math.round(process.uptime() * 1000) })

        return
      }

      if (req.method === 'GET' && requestUrl.pathname === '/v1/state') {
        json(res, 200, { apiVersion: API_VERSION, ok: true, state: await options.getState() })

        return
      }

      if (req.method === 'POST' && requestUrl.pathname === '/v1/command') {
        const command = await readJsonBody(req)

        if (!validCommand(command)) {
          json(res, 400, { error: 'invalid-command', ok: false })

          return
        }

        json(res, 200, { ok: true, result: await options.runCommand(command) })

        return
      }

      json(res, 404, { error: 'not-found', ok: false })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const status = message === 'request-body-too-large' ? 413 : message === 'unsupported-command' ? 400 : 500

      options.log?.(`[maintenance-api] request failed: ${message}`)
      json(res, status, { error: message, ok: false })
    }
  })

  server.headersTimeout = 3_000
  server.keepAliveTimeout = 1_000
  server.requestTimeout = 10_000

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })

  const address = server.address()

  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('maintenance-api-address-unavailable')
  }

  const descriptor = {
    apiVersion: API_VERSION,
    host: '127.0.0.1',
    pid: process.pid,
    port: address.port,
    startedAt: new Date().toISOString(),
    token
  }

  writeDescriptor(options.descriptorPath, descriptor)

  let closed = false

  return {
    descriptorPath: options.descriptorPath,
    port: address.port,
    token,
    close: async () => {
      if (closed) {
        return
      }

      closed = true
      removeOwnedDescriptor(options.descriptorPath, token)
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  }
}
