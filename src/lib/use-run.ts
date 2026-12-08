import * as React from "react"

import { branchRecording, initialRun, parseSse, reduceRun, runAt, type RecordedChunk, type RunState, type StreamChunk } from "@/lib/ui-stream"

/**
 * Reads a live UI message stream (the body of a `toUIMessageStreamResponse()` reply) chunk by chunk.
 * Lines can be split across network reads, so a partial last line is kept until its end arrives.
 */
export async function* readUIMessageStream(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamChunk> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const cut = done ? buffer.length : buffer.lastIndexOf("\n") + 1
      for (const chunk of parseSse(buffer.slice(0, cut))) yield chunk
      buffer = buffer.slice(cut)
      if (done) return
    }
  } finally {
    reader.releaseLock()
  }
}

/** Folds a live stream into run state. Pass `null` until a request starts. */
export function useLiveRun(body: ReadableStream<Uint8Array> | null): RunState {
  const [state, dispatch] = React.useReducer(
    (s: RunState, a: { chunk: StreamChunk; at: number } | "reset") => (a === "reset" ? initialRun : reduceRun(s, a.chunk, a.at)),
    initialRun,
  )
  React.useEffect(() => {
    if (!body) return
    dispatch("reset")
    const start = performance.now()
    let cancelled = false
    void (async () => {
      try {
        for await (const chunk of readUIMessageStream(body)) {
          if (cancelled) return
          dispatch({ chunk, at: performance.now() - start })
        }
      } catch (e) {
        if (!cancelled) dispatch({ chunk: { type: "error", errorText: e instanceof Error ? e.message : "The stream broke." }, at: performance.now() - start })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [body])
  return state
}

export interface Replay {
  state: RunState
  /** Milliseconds of the recording played so far. */
  position: number
  duration: number
  playing: boolean
  play: () => void
  pause: () => void
  restart: () => void
  seek: (ms: number) => void
  /** Answer an approval the replay is holding at; playback continues from there. */
  decide: (approvalId: string, approved: boolean) => void
  /** True while playback is stopped at an approval nobody has answered yet. */
  holding: boolean
}

/**
 * Replays a recorded run in real time (or `speed` times faster). Used by the demo and the tests: the same recording
 * always gives the same states, so a test can seek to any moment and assert what is on screen.
 * With reduced motion requested, autoplay jumps straight to the end.
 */
export function useRecordedRun(source: readonly RecordedChunk[], options: { autoplay?: boolean; speed?: number; interactive?: boolean } = {}): Replay {
  const { autoplay = false, speed = 1, interactive = false } = options
  const [decisions, setDecisions] = React.useState<Record<string, boolean>>({})
  const branched = React.useMemo(() => (interactive ? branchRecording(source, decisions) : { recording: [...source], holdAt: undefined }), [source, decisions, interactive])
  const recording = branched.recording
  const end = recording.length ? Math.max(...recording.map((c) => c.at)) : 0
  const duration = branched.holdAt ?? end
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  const [position, setPosition] = React.useState(autoplay && reduced ? duration : 0)
  const [playing, setPlaying] = React.useState(autoplay && !reduced)

  React.useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const delta = (now - last) * speed
      last = now
      setPosition((p) => {
        const next = Math.min(duration, p + delta)
        if (next >= duration) setPlaying(false)
        return next
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, duration, speed])

  const shown = Math.min(position, duration)
  const state = React.useMemo(() => runAt(recording, shown), [recording, shown])
  return {
    state,
    position: shown,
    duration,
    playing,
    play: () => {
      setPosition((p) => (Math.min(p, duration) >= duration ? 0 : p))
      setPlaying(true)
    },
    pause: () => setPlaying(false),
    restart: () => {
      setDecisions({})
      setPosition(reduced ? Number.POSITIVE_INFINITY : 0)
      setPlaying(!reduced)
    },
    decide: (approvalId, approved) => {
      setDecisions((d) => ({ ...d, [approvalId]: approved }))
      setPlaying(!reduced)
      if (reduced) setPosition(Number.POSITIVE_INFINITY)
    },
    holding: branched.holdAt !== undefined && shown >= branched.holdAt,
    seek: (ms) => {
      setPlaying(false)
      setPosition(Math.max(0, Math.min(duration, ms)))
    },
  }
}
