/**
 * Reads the AI SDK UI message stream (the `data: {...}` server-sent events a `toUIMessageStreamResponse()` sends) and
 * folds it into the state of one agent run: its text, its tool calls with their input, approval, output or error,
 * its steps, and how it ended. No dependency on the `ai` package, so it also reads a recorded stream in a test or demo.
 *
 * Every chunk type this file does not know is ignored, never thrown on: a newer SDK must not break an older block.
 */

export type ToolState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approved"
  | "denied"
  | "output-available"
  | "output-error"
  | "input-error"

export interface ToolCall {
  id: string
  name: string
  state: ToolState
  /** The raw input text as it streams; may be half a JSON document. */
  inputText: string
  /** The parsed input, or undefined while it is still streaming or if it never parses. */
  input: unknown
  output: unknown
  errorText: string | undefined
  approvalId: string | undefined
  approvalReason: string | undefined
  denialReason: string | undefined
  step: number
  startedAt: number
  endedAt: number | undefined
}

export type RunStatus = "idle" | "streaming" | "awaiting-approval" | "done" | "error" | "aborted"

export interface RunUsage {
  inputTokens: number | undefined
  outputTokens: number | undefined
  totalTokens: number | undefined
}

export interface RunState {
  messageId: string | undefined
  status: RunStatus
  text: string
  reasoning: string
  tools: ToolCall[]
  steps: number
  errorText: string | undefined
  abortReason: string | undefined
  finishReason: string | undefined
  usage: RunUsage | undefined
  metadata: Record<string, unknown>
  startedAt: number | undefined
  endedAt: number | undefined
}

/** One chunk of the stream. Known fields are read defensively; `type` is the only field every chunk has. */
export type StreamChunk = { type: string } & Record<string, unknown>

/** A recorded stream: each chunk with the milliseconds since the run started. */
export interface RecordedChunk {
  at: number
  chunk: StreamChunk
}

export const initialRun: RunState = {
  messageId: undefined,
  status: "idle",
  text: "",
  reasoning: "",
  tools: [],
  steps: 0,
  errorText: undefined,
  abortReason: undefined,
  finishReason: undefined,
  usage: undefined,
  metadata: {},
  startedAt: undefined,
  endedAt: undefined,
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined)
const obj = (v: unknown): Record<string, unknown> | undefined =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined

/** Parse a JSON document that may still be arriving. Returns undefined rather than throwing. */
export function parseMaybeJson(text: string): unknown {
  if (text.trim() === "") return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/** Split server-sent-event text into chunks. Ignores comments, blank lines, `[DONE]` and lines that are not JSON. */
export function parseSse(text: string): StreamChunk[] {
  const out: StreamChunk[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue
    const body = line.slice(5).trim()
    if (body === "" || body === "[DONE]") continue
    const value = obj(parseMaybeJson(body))
    if (value && typeof value.type === "string") out.push(value as StreamChunk)
  }
  return out
}

function updateTool(state: RunState, id: string | undefined, change: (t: ToolCall) => ToolCall): RunState {
  if (id === undefined) return state
  let found = false
  const tools = state.tools.map((t) => {
    if (t.id !== id) return t
    found = true
    return change(t)
  })
  return found ? { ...state, tools } : state
}

function newTool(id: string, name: string, step: number, at: number): ToolCall {
  return {
    id,
    name,
    state: "input-streaming",
    inputText: "",
    input: undefined,
    output: undefined,
    errorText: undefined,
    approvalId: undefined,
    approvalReason: undefined,
    denialReason: undefined,
    step,
    startedAt: at,
    endedAt: undefined,
  }
}

function settleOpenTools(tools: ToolCall[], at: number): ToolCall[] {
  return tools.map((t) => (t.endedAt === undefined ? { ...t, endedAt: at } : t))
}

/** Whether a run is still moving: the UI shows a live state and keeps Stop enabled. */
export const isLive = (s: RunState): boolean => s.status === "streaming" || s.status === "awaiting-approval"

/**
 * Fold one chunk into the run. Pure: the same chunks always give the same state, so a recorded run replays exactly.
 * `at` is milliseconds since the run started (from the recording, or Date.now() minus the start when live).
 */
export function reduceRun(state: RunState, chunk: StreamChunk, at = 0): RunState {
  const started = state.startedAt ?? at
  const s: RunState =
    state.status === "idle" ? { ...state, status: "streaming", startedAt: started } : state
  if (s.status === "done" || s.status === "error" || s.status === "aborted") return s

  switch (chunk.type) {
    case "start": {
      const meta = obj(chunk.messageMetadata)
      return { ...s, messageId: str(chunk.messageId) ?? s.messageId, metadata: meta ? { ...s.metadata, ...meta } : s.metadata }
    }
    case "message-metadata": {
      const meta = obj(chunk.messageMetadata)
      return meta ? { ...s, metadata: { ...s.metadata, ...meta } } : s
    }
    case "start-step":
      return { ...s, steps: s.steps + 1 }
    case "text-delta":
      return { ...s, text: s.text + (str(chunk.delta) ?? "") }
    case "reasoning-delta":
      return { ...s, reasoning: s.reasoning + (str(chunk.delta) ?? "") }
    case "tool-input-start": {
      const id = str(chunk.toolCallId)
      if (id === undefined || s.tools.some((t) => t.id === id)) return s
      return { ...s, tools: [...s.tools, newTool(id, str(chunk.toolName) ?? "tool", Math.max(s.steps, 1), at)] }
    }
    case "tool-input-delta":
      return updateTool(s, str(chunk.toolCallId), (t) => {
        const inputText = t.inputText + (str(chunk.inputTextDelta) ?? "")
        return { ...t, inputText, input: parseMaybeJson(inputText) }
      })
    case "tool-input-available": {
      const id = str(chunk.toolCallId)
      if (id === undefined) return s
      const base = s.tools.some((t) => t.id === id)
        ? s
        : { ...s, tools: [...s.tools, newTool(id, str(chunk.toolName) ?? "tool", Math.max(s.steps, 1), at)] }
      return updateTool(base, id, (t) => ({
        ...t,
        state: "input-available",
        input: chunk.input,
        inputText: t.inputText || safeStringify(chunk.input),
      }))
    }
    case "tool-input-error":
      return updateTool(s, str(chunk.toolCallId), (t) => ({
        ...t,
        state: "input-error",
        input: chunk.input,
        errorText: str(chunk.errorText) ?? "The tool input was not valid.",
        endedAt: at,
      }))
    case "tool-approval-request": {
      const next = updateTool(s, str(chunk.toolCallId), (t) => ({
        ...t,
        state: "approval-requested",
        approvalId: str(chunk.approvalId),
        approvalReason: str(chunk.reason),
      }))
      return { ...next, status: "awaiting-approval" }
    }
    case "tool-approval-response": {
      const approvalId = str(chunk.approvalId)
      const approved = chunk.approved === true
      const tools = s.tools.map((t) =>
        t.approvalId !== undefined && t.approvalId === approvalId
          ? { ...t, state: approved ? ("approved" as const) : ("denied" as const), denialReason: approved ? undefined : str(chunk.reason), endedAt: approved ? undefined : at }
          : t,
      )
      const waiting = tools.some((t) => t.state === "approval-requested")
      return { ...s, tools, status: waiting ? "awaiting-approval" : "streaming" }
    }
    case "tool-output-available":
      if (chunk.preliminary === true) return updateTool(s, str(chunk.toolCallId), (t) => ({ ...t, output: chunk.output }))
      return updateTool(s, str(chunk.toolCallId), (t) => ({ ...t, state: "output-available", output: chunk.output, endedAt: at }))
    case "tool-output-error":
      return updateTool(s, str(chunk.toolCallId), (t) => ({
        ...t,
        state: "output-error",
        errorText: str(chunk.errorText) ?? "The tool failed.",
        endedAt: at,
      }))
    case "tool-output-denied":
      return updateTool(s, str(chunk.toolCallId), (t) => ({ ...t, state: "denied", endedAt: t.endedAt ?? at }))
    case "error":
      return { ...s, status: "error", errorText: str(chunk.errorText) ?? "The run failed.", endedAt: at, tools: settleOpenTools(s.tools, at) }
    case "abort":
      return { ...s, status: "aborted", abortReason: str(chunk.reason), endedAt: at, tools: settleOpenTools(s.tools, at) }
    case "finish": {
      const meta = obj(chunk.messageMetadata)
      const reason = str(chunk.finishReason)
      const usageSource = obj(meta?.usage) ?? meta
      const usage: RunUsage | undefined = usageSource
        ? { inputTokens: num(usageSource.inputTokens), outputTokens: num(usageSource.outputTokens), totalTokens: num(usageSource.totalTokens) }
        : s.usage
      return {
        ...s,
        status: reason === "error" ? "error" : "done",
        finishReason: reason,
        usage,
        metadata: meta ? { ...s.metadata, ...meta } : s.metadata,
        endedAt: at,
        tools: settleOpenTools(s.tools, at),
      }
    }
    default:
      return s
  }
}

/** Fold a whole list of chunks, for a finished recording or a test. */
export function foldRun(chunks: readonly (StreamChunk | RecordedChunk)[]): RunState {
  return chunks.reduce<RunState>((acc, c) => ("chunk" in c && typeof c.at === "number" ? reduceRun(acc, c.chunk as StreamChunk, c.at) : reduceRun(acc, c as StreamChunk, 0)), initialRun)
}

/** The run's state after `ms` of a recording has played: what a scrubber or a paused replay shows. */
export function runAt(recording: readonly RecordedChunk[], ms: number): RunState {
  return foldRun(recording.filter((c) => c.at <= ms))
}

export function safeStringify(value: unknown): string {
  if (value === undefined) return ""
  try {
    return JSON.stringify(value, null, 2) ?? ""
  } catch {
    return String(value)
  }
}

/** Duration of a tool call or run in a short human form: 840 ms, 2.4 s, 3 min 05 s. */
export function formatDuration(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return ""
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const m = Math.floor(ms / 60_000)
  const sec = Math.round((ms % 60_000) / 1000)
  return `${m} min ${String(sec).padStart(2, "0")} s`
}

/**
 * Makes a recording interactive: the recording's own answers to approval requests are replaced by `decisions`
 * (approvalId -> approved). A denied call gets a tool-output-denied and loses its recorded output; an approved one
 * keeps the recording's output. `holdAt` is where playback must stop: the first approval request still unanswered.
 */
export function branchRecording(recording: readonly RecordedChunk[], decisions: Readonly<Record<string, boolean>>): { recording: RecordedChunk[]; holdAt: number | undefined } {
  const out: RecordedChunk[] = []
  const deniedCalls = new Set<string>()
  const approvedCalls = new Set<string>()
  let holdAt: number | undefined
  for (const c of recording) {
    const { chunk } = c
    if (chunk.type === "tool-approval-response") continue
    const call = typeof chunk.toolCallId === "string" ? chunk.toolCallId : undefined
    if (call && deniedCalls.has(call) && (chunk.type === "tool-output-available" || chunk.type === "tool-output-error" || chunk.type === "tool-output-denied")) continue
    if (call && approvedCalls.has(call) && chunk.type === "tool-output-denied") continue
    out.push(c)
    if (chunk.type !== "tool-approval-request" || typeof chunk.approvalId !== "string") continue
    const decided = decisions[chunk.approvalId]
    if (decided === undefined) {
      holdAt ??= c.at
      continue
    }
    out.push({ at: c.at, chunk: { type: "tool-approval-response", approvalId: chunk.approvalId, approved: decided } })
    if (decided && call) approvedCalls.add(call)
    if (!decided && call) {
      deniedCalls.add(call)
      out.push({ at: c.at, chunk: { type: "tool-output-denied", toolCallId: call } })
    }
  }
  return { recording: out, holdAt }
}
