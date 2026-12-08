import { AlertCircleIcon, BanIcon, CheckIcon, CircleDashedIcon, HandIcon, LoaderIcon, OctagonXIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import { cn } from "@/lib/utils"
import { formatDuration, isLive, safeStringify, type RunState, type ToolCall } from "@/lib/ui-stream"

export const runTraceLabels = {
  title: "Agent run",
  status: {
    idle: "Not started",
    streaming: "Running",
    "awaiting-approval": "Waiting for approval",
    done: "Finished",
    error: "Failed",
    aborted: "Stopped",
  },
  tool: {
    "input-streaming": "Preparing",
    "input-available": "Running",
    "approval-requested": "Needs approval",
    approved: "Approved, running",
    denied: "Denied",
    "output-available": "Done",
    "output-error": "Failed",
    "input-error": "Invalid input",
  },
  input: "Input",
  output: "Output",
  error: "Error",
  reason: "Reason",
  approve: "Approve",
  deny: "Deny",
  stop: "Stop",
  noTools: "No tool calls yet.",
  tokens: (n: number) => `${n.toLocaleString("en-US")} tokens`,
  steps: (n: number) => (n === 1 ? "1 step" : `${n} steps`),
}

export type RunTraceLabels = typeof runTraceLabels

export interface RunTraceProps {
  run: RunState
  /** Called with the approval id when the person approves a tool call. Without it, no buttons are shown. */
  onApprove?: (approvalId: string, tool: ToolCall) => void
  onDeny?: (approvalId: string, tool: ToolCall) => void
  /** Called when the person presses Stop while the run is live. Without it, no Stop button is shown. */
  onStop?: () => void
  /** Show the assistant's text under the trace. */
  showText?: boolean
  labels?: RunTraceLabels
  /** Heading level for the block title, to fit the page outline. Default h2. */
  headingLevel?: 2 | 3 | 4
  className?: string
}

function ToolIcon({ state }: { state: ToolCall["state"] }) {
  switch (state) {
    case "input-streaming":
      return <CircleDashedIcon />
    case "input-available":
    case "approved":
      return <LoaderIcon className="motion-safe:animate-spin" />
    case "approval-requested":
      return <HandIcon />
    case "denied":
      return <BanIcon />
    case "output-available":
      return <CheckIcon />
    case "output-error":
    case "input-error":
      return <AlertCircleIcon />
  }
}

function lineStatus(t: ToolCall): "running" | "error" | "pending" | undefined {
  if (t.state === "output-error" || t.state === "input-error") return "error"
  if (t.state === "input-streaming" || t.state === "input-available" || t.state === "approved") return "running"
  if (t.state === "approval-requested") return "pending"
  return undefined
}

function Code({ children, label }: { children: string; label: string }) {
  return (
    <div className="mt-1 min-w-0">
      <div className="text-xs font-medium text-foreground">{label}</div>
      <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-muted p-2 font-mono text-xs break-all whitespace-pre-wrap text-foreground">
        {children}
      </pre>
    </div>
  )
}

function ToolRow({ tool, labels, onApprove, onDeny, runEnded }: { tool: ToolCall; labels: RunTraceLabels; onApprove: RunTraceProps["onApprove"]; onDeny: RunTraceProps["onDeny"]; runEnded: number | undefined }) {
  const status = lineStatus(tool)
  const end = tool.endedAt ?? runEnded
  const took = end !== undefined ? formatDuration(end - tool.startedAt) : ""
  const input = tool.input !== undefined ? safeStringify(tool.input) : tool.inputText
  const waiting = tool.state === "approval-requested" && tool.approvalId !== undefined
  return (
    <div role="listitem" className="min-w-0" data-testid="tool-row" data-state={tool.state}>
      <TraceCollapsible defaultOpen={waiting}>
        <TraceCollapsibleTrigger>
          <TraceLine status={status} className="data-[status=pending]:opacity-100">
            <TraceIcon>
              <ToolIcon state={tool.state} />
            </TraceIcon>
            <TraceTitle className="font-mono">{tool.name}</TraceTitle>
            <TraceDescription className="text-muted-foreground">
              {labels.tool[tool.state]}
              {took ? ` · ${took}` : ""}
            </TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          {input ? <Code label={labels.input}>{input}</Code> : null}
          {tool.state === "output-available" || tool.output !== undefined ? <Code label={labels.output}>{safeStringify(tool.output)}</Code> : null}
          {tool.errorText ? <Code label={labels.error}>{tool.errorText}</Code> : null}
          {tool.approvalReason && tool.state === "approval-requested" ? (
            <p className="mt-2 text-xs">
              <span className="font-medium text-foreground">{labels.reason}: </span>
              {tool.approvalReason}
            </p>
          ) : null}
          {tool.denialReason ? (
            <p className="mt-2 text-xs">
              <span className="font-medium text-foreground">{labels.reason}: </span>
              {tool.denialReason}
            </p>
          ) : null}
        </TraceCollapsibleContent>
      </TraceCollapsible>
      {waiting && (onApprove || onDeny) ? (
        <div className="mt-2 ml-6 flex flex-wrap gap-2" role="group" aria-label={`${labels.tool["approval-requested"]}: ${tool.name}`}>
          {onApprove ? (
            <Button size="sm" onClick={() => onApprove(tool.approvalId as string, tool)}>
              {labels.approve}
            </Button>
          ) : null}
          {onDeny ? (
            <Button size="sm" variant="outline" onClick={() => onDeny(tool.approvalId as string, tool)}>
              {labels.deny}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * One agent run as it streams: each tool call with its live state, input, output, error, approval and how long it
 * took; the run's own status, steps and tokens; and Stop while it is live. Built from shadcn's Trace rows.
 */
export function RunTrace({ run, onApprove, onDeny, onStop, showText = true, labels = runTraceLabels, headingLevel = 2, className }: RunTraceProps) {
  const HeadingTag = `h${headingLevel}` as const
  const live = isLive(run)
  const total = run.endedAt !== undefined && run.startedAt !== undefined ? formatDuration(run.endedAt - run.startedAt) : ""
  const model = typeof run.metadata.model === "string" ? run.metadata.model : undefined
  return (
    <section className={cn("flex min-w-0 flex-col gap-3", className)} aria-label={labels.title} data-slot="run-trace" data-status={run.status}>
      <header className="flex flex-wrap items-center gap-2">
        <HeadingTag className="text-sm font-medium">{labels.title}</HeadingTag>
        <Badge
          variant={run.status === "done" ? "secondary" : "outline"}
          className={run.status === "error" ? "border-destructive text-destructive dark:text-foreground" : undefined}
          role="status"
          aria-live="polite"
          data-testid="run-status"
        >
          {run.status === "error" ? <OctagonXIcon /> : null}
          {labels.status[run.status]}
        </Badge>
        <span className="text-xs text-muted-foreground tabular-nums">
          {[model, run.steps ? labels.steps(run.steps) : "", run.usage?.totalTokens !== undefined ? labels.tokens(run.usage.totalTokens) : "", total]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {live && onStop ? (
          <Button size="sm" variant="outline" className="ml-auto" onClick={onStop}>
            {labels.stop}
          </Button>
        ) : null}
      </header>
      {run.tools.length === 0 ? (
        <p className="text-sm text-muted-foreground">{labels.noTools}</p>
      ) : (
        <Trace role="list">
          {run.tools.map((t) => (
            <ToolRow key={t.id} tool={t} labels={labels} onApprove={onApprove} onDeny={onDeny} runEnded={run.endedAt} />
          ))}
        </Trace>
      )}
      {run.errorText ? (
        <p role="alert" className="text-sm break-all text-destructive">
          {run.errorText}
        </p>
      ) : null}
      {run.abortReason ? <p className="text-sm text-muted-foreground">{run.abortReason}</p> : null}
      {showText && run.text ? <p className="text-sm leading-relaxed [overflow-wrap:anywhere]" data-testid="run-text">{run.text}</p> : null}
    </section>
  )
}
