#!/usr/bin/env node
import { writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const args = process.argv.slice(2)
if (args.join(' ') === 'login status') {
  console.error(process.env.TEST_LOGIN || 'Logged in using ChatGPT')
  process.exit(0)
}
assert.equal(process.env.OPENAI_API_KEY, undefined)
assert.ok(args.includes('read-only') && args.includes('--ignore-user-config'))
assert.ok(args.includes('forced_login_method="chatgpt"'))
assert.ok(args.includes('features.shell_tool=false'))
assert.equal(args.at(-1), '-')
let input = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) input += chunk
const { source, instruction, history } = JSON.parse(input.trim().split('\n').at(-1))
assert.equal(args.includes(source), false)
if (instruction === 'fail') { console.error('secret data'); process.exit(1) }
if (instruction === 'wait') {
  if (process.env.TEST_PID) writeFileSync(process.env.TEST_PID, String(process.pid))
  await new Promise(resolve => setTimeout(resolve, 30000))
}
const answer = instruction === 'history' ? String(history.length)
  : instruction === 'echo' ? source : 'I fixed the subject–verb agreement and removed an unnecessary modifier.'
const replacement = source.replace('results shows', 'results show').replace('very clearly ', 'clearly ')
writeFileSync(args[args.indexOf('--output-last-message') + 1],
  instruction === 'invalid' ? 'invalid' : JSON.stringify({ answer, replacement }))
