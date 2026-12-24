# @lattex/codex

A standalone Node.js 22+ ES module for the local Codex CLI. It has no runtime package dependencies and can be used independently of Chrome or Overleaf. Deploy `index.mjs` and `reply.schema.json` together.

```js
import { createCodex } from './packages/codex/index.mjs'

const codex = createCodex()
await codex.status() // { auth: 'chatgpt' }
const models = await codex.models()
const model = models.find(item => item.efforts.includes('high'))
const result = await codex.request({
  mode: 'edit',
  source: String.raw`Our results shows that $x > 0$.`,
  instruction: 'Correct the grammar and preserve the equation.',
  history: [],
  ...(model && { model: model.id, reasoningEffort: 'high' }),
}, { signal: AbortSignal.timeout(120_000) })

console.log(result.answer, result.replacement)
```

- `createCodex({ executable, prefix, timeout })` defaults to `codex`, an empty argument array, and 180,000 ms. Only trusted installation code should set the executable and arguments. On Windows, prefer the absolute path to codex.exe.
- `status()` checks the CLI sign-in method. It cannot confirm model access or remaining quota.
- `models()` checks the login and reads the visible catalog from `codex debug models`. It returns an array of `{ id, name, efforts, defaultEffort }`. An empty `efforts` array means there is no selectable effort. Refresh the list after switching accounts.
- Pass `model` as the ID and optionally set `reasoningEffort` to one of that model’s `efforts` (for example, `xhigh` for Extra high). The CLI and the account determine final availability. Omit both fields to leave the defaults unchanged. Requests with default settings work even if the CLI cannot list models.
- `request()` checks the sign-in method before each call. The source limit is 80,000 characters in Ask mode and 16,000 in Edit mode. Prompts are limited to 2,000 characters and history to four exchanges. Limits use JavaScript string lengths.
- Ask mode always returns a null `replacement`. Edit mode returns the complete revised passage or null. The client leaves the original files untouched.
- Handle failures through `CodexError.code`. Possible codes include LOGIN_REQUIRED, CLI_MISSING, UPDATE_CLI, MODELS_UNAVAILABLE, INVALID_MODEL, LIMIT, BAD_REQUEST, BAD_REPLY, CANCELLED, TIMEOUT, and CLI_FAILED. Keep source text and CLI output out of public logs.

## Reuse in an Overleaf fork

Run the module on each collaborator’s machine to use their own Codex subscription. A shared installation would use the server’s CLI account. Chrome Native Messaging requires an extension. A fork could retain that extension as a bridge or use a separate desktop companion. Validate origins, authenticate each user, require approval for edits, and enforce input limits at the transport boundary.

The editor should record the document ID, revision, and target range before sending a request. Check permissions and verify the original text again before applying an approved suggestion. The editor handles collaboration conflicts.
