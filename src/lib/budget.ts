/** Budget arithmetic shared by the budget meter and the spend dashboard. Amounts are in integer minor units (cents). */

export type BudgetLevel = "ok" | "warn" | "critical" | "over"

export interface BudgetThresholds {
  /** Fraction of the limit at which the meter warns. Default 0.8. */
  warn: number
  /** Fraction at which it turns critical. Default 0.95. */
  critical: number
}

export const defaultThresholds: BudgetThresholds = { warn: 0.8, critical: 0.95 }

export function budgetLevel(used: number, limit: number, t: BudgetThresholds = defaultThresholds): BudgetLevel {
  if (!(limit > 0)) return used > 0 ? "over" : "ok"
  const r = used / limit
  if (r > 1) return "over"
  if (r >= t.critical) return "critical"
  if (r >= t.warn) return "warn"
  return "ok"
}

/** Percent used, rounded down and clamped to 0..100 for a progress bar (the real figure may pass 100). */
export function percentUsed(used: number, limit: number): number {
  if (!(limit > 0)) return used > 0 ? 100 : 0
  return Math.max(0, Math.min(100, Math.floor((used / limit) * 100)))
}

/**
 * Days until the limit runs out at the current rate, or undefined if it will not within the period.
 * `elapsedDays` is how far into the period we are (> 0).
 */
export function daysToLimit(used: number, limit: number, elapsedDays: number, periodDays: number): number | undefined {
  if (!(elapsedDays > 0) || !(limit > 0) || used <= 0) return undefined
  if (used >= limit) return 0
  const perDay = used / elapsedDays
  const left = (limit - used) / perDay
  return elapsedDays + left <= periodDays ? Math.ceil(left) : undefined
}

export type UnitFormat = { kind: "money"; currency: string } | { kind: "count"; unit: string }

export function formatAmount(minorOrCount: number, format: UnitFormat): string {
  if (format.kind === "money") {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: format.currency }).format(minorOrCount / 100)
  }
  return `${new Intl.NumberFormat("en-US", { notation: minorOrCount >= 100_000 ? "compact" : "standard", maximumFractionDigits: minorOrCount >= 100_000 ? 2 : 0 }).format(minorOrCount)} ${format.unit}`
}
