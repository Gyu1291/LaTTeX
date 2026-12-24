export interface Request {
  mode: 'ask' | 'edit'
  instruction: string
  source: string
  history?: {question: string; answer: string}[]
}

export interface Reply {
  answer: string
  replacement: string | null
}

export class CodexError extends Error {
  readonly code: string
  constructor(code: string)
}

export interface CodexClient {
  status(options?: {signal?: AbortSignal}): Promise<{auth: 'chatgpt'}>
  request(input: Request, options?: {signal?: AbortSignal}): Promise<Reply>
}

export function createCodex(options?: {
  executable?: string
  prefix?: string[]
  timeout?: number
}): CodexClient
