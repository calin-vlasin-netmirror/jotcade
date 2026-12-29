/** Work that one group of replays may use. A million units take about 45 ms, and the AI
 * service allows 120 seconds of computing. The limits on ticks and runs bound small
 * games first. A large game spends up to 4,000 units on each tick, so a lower limit
 * would reject a paid step only because its rules take longer to check. */
export const replayWork=40_000_000
