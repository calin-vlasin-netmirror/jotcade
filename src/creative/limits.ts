// Input and time are pooled across all calls. A second distinct correction
// can reuse unspent output in the two-build/two-review reservation.
export const creativeLimits = {
  buildKiB: 148,
  reviewKiB: 140,
  totalKiB: 320,
  buildOutput: 5600,
  reviewOutput: 900,
  deadlineMs: 115_000,
} as const
