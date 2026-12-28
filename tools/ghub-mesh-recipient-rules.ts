// Which recipients the dashboard may address (#310). known is 1 only when the name is a
// configured peer, a provider name, a registered address, or an address learned from the
// Mesh ledger or a history read; isHub is 1 when it is the hub itself.
// Bound to the real function by tools/ghub-mesh-history.test.mjs (HISTORY-310).
// gdp: law unknown_never_admitted: result == 0 || known >= 1
// gdp: law self_never_admitted: result == 0 || isHub < 1
// gdp: law known_other_admitted: result == 1 || known < 1 || isHub >= 1
export function admitRecipient(known: number, isHub: number): number {
  if (known < 1 || isHub >= 1) return 0
  return 1
}
