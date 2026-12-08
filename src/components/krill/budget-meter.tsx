import { AlertTriangleIcon, OctagonAlertIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { budgetLevel, daysToLimit, defaultThresholds, formatAmount, percentUsed, type BudgetLevel, type BudgetThresholds, type UnitFormat } from "@/lib/budget"
import { cn } from "@/lib/utils"

export const budgetMeterLabels = {
  of: "of",
  level: { ok: "Within budget", warn: "Nearing the limit", critical: "Almost at the limit", over: "Over the limit" } satisfies Record<BudgetLevel, string>,
  runsOutIn: (days: number) => (days === 0 ? "Limit reached" : days === 1 ? "At this rate, runs out tomorrow" : `At this rate, runs out in ${days} days`),
  resets: (when: string) => `Resets ${when}`,
  action: "Raise limit",
}

export type BudgetMeterLabels = typeof budgetMeterLabels

export interface BudgetMeterProps {
  /** What is being metered, for the heading and the progress bar's accessible name. */
  title: string
  /** Used so far, in minor units for money (cents) or a plain count for tokens, credits or requests. */
  used: number
  limit: number
  format: UnitFormat
  thresholds?: BudgetThresholds
  /** Days elapsed and total days in the period, to forecast when the limit is reached. */
  period?: { elapsedDays: number; totalDays: number; resetsLabel?: string }
  /** Shown as a button when the level is warn, critical or over. */
  onAction?: () => void
  labels?: BudgetMeterLabels
  /** Heading level for the title, to fit the page outline. Default h2. */
  headingLevel?: 2 | 3 | 4
  className?: string
}

const tone: Record<BudgetLevel, string> = {
  ok: "",
  warn: "**:data-[slot=progress-indicator]:bg-amber-500",
  critical: "**:data-[slot=progress-indicator]:bg-orange-600",
  over: "**:data-[slot=progress-indicator]:bg-destructive",
}

/**
 * How much of a budget, credit pack or plan limit is used: amount, percentage, a coloured level at the warn and
 * critical thresholds, an over-limit state, a forecast of when the limit is reached, and an action when it matters.
 */
export function BudgetMeter({ title, used, limit, format, thresholds = defaultThresholds, period, onAction, labels = budgetMeterLabels, headingLevel = 2, className }: BudgetMeterProps) {
  const HeadingTag = `h${headingLevel}` as const
  const level = budgetLevel(used, limit, thresholds)
  const pct = percentUsed(used, limit)
  const days = period ? daysToLimit(used, limit, period.elapsedDays, period.totalDays) : undefined
  const realPct = limit > 0 ? Math.round((used / limit) * 100) : 0
  return (
    <section className={cn("flex min-w-0 flex-col gap-2 rounded-lg border p-4", className)} data-slot="budget-meter" data-level={level} aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <HeadingTag className="text-sm font-medium">{title}</HeadingTag>
        <p className="text-sm tabular-nums">
          <span className="font-medium">{formatAmount(used, format)}</span>
          <span className="text-muted-foreground">
            {" "}
            {labels.of} {formatAmount(limit, format)} · {realPct}%
          </span>
        </p>
      </div>
      <Progress value={pct} aria-label={`${title}: ${realPct}%`} className={tone[level]} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className={cn("flex items-center gap-1", level === "over" ? "text-destructive" : level === "ok" ? "text-muted-foreground" : "text-foreground")} role={level === "ok" ? undefined : "status"}>
          {level === "over" ? <OctagonAlertIcon className="size-3.5" aria-hidden /> : level !== "ok" ? <AlertTriangleIcon className="size-3.5" aria-hidden /> : null}
          {labels.level[level]}
          {days !== undefined && level !== "over" ? ` · ${labels.runsOutIn(days)}` : ""}
        </p>
        {period?.resetsLabel ? <p className="text-muted-foreground">{labels.resets(period.resetsLabel)}</p> : null}
      </div>
      {onAction && level !== "ok" ? (
        <Button size="sm" variant={level === "over" ? "default" : "outline"} className="self-start" onClick={onAction}>
          {labels.action}
        </Button>
      ) : null}
    </section>
  )
}
