import { diffWordsWithSpace } from './diff.js'

export function compare(source, replacement, from) {
  const parts = diffWordsWithSpace(source, replacement, { timeout: 200, maxEditLength: 1800 }) ??
    [{ removed: true, value: source }, { added: true, value: replacement }]
  let offset = from
  const changes = []
  for (const { value, removed, added } of parts) {
    if (removed || added) {
      if (changes.at(-1)?.to !== offset) changes.push({ from: offset, to: offset, insert: '' })
      if (removed) changes.at(-1).to += value.length
      else changes.at(-1).insert += value
    }
    if (!added) offset += value.length
  }
  return { parts, changes }
}
