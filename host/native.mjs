import { endianness } from 'node:os'
import { readFileSync } from 'node:fs'
import { createCodex, CodexError } from '../packages/codex/index.mjs'
import { extensionId } from './identity.mjs'

// Each Native Messaging port gets one process and exactly one request.
// Closing the panel or cancelling the port also stops the child CLI.
if (process.argv[2] !== 'chrome-extension://' + extensionId + '/') process.exit(1)
const controller = new AbortController()
const { signal } = controller
process.stdin.on('end', () => controller.abort())
process.on('SIGTERM', () => controller.abort())
const little = endianness() === 'LE'
let received = Buffer.alloc(0)
let started = false

function respond(message) {
  if (signal.aborted) return
  const body = Buffer.from(JSON.stringify(message))
  const header = Buffer.alloc(4)
  if (little) header.writeUInt32LE(body.length)
  else header.writeUInt32BE(body.length)
  process.stdout.write(Buffer.concat([header, body]), () => process.exit(0))
}

async function handle(body) {
  try {
    const client = createCodex(JSON.parse(readFileSync(new URL('config.json', import.meta.url))))
    const message = JSON.parse(body)
    let result
    if (message?.type === 'status') result = await client.status({ signal })
    else if (message?.type === 'models') result = await client.models({ signal })
    else if (message?.type === 'request') result = await client.request(message.payload, { signal })
    else throw new CodexError('BAD_REQUEST')
    respond({ ok: true, result })
  } catch (error) {
    respond({ ok: false, error: error instanceof CodexError ? error.code : 'HOST_ERROR' })
  }
}

process.stdin.on('data', chunk => {
  if (started) return
  received = Buffer.concat([received, chunk])
  if (received.length < 4) return
  const size = little ? received.readUInt32LE() : received.readUInt32BE()
  if (size > 768 * 1024 || received.length > size + 4 || !size) {
    started = true
    respond({ ok: false, error: 'BAD_REQUEST' })
  } else if (received.length === size + 4) {
    started = true
    void handle(received.subarray(4).toString('utf8'))
  }
})
