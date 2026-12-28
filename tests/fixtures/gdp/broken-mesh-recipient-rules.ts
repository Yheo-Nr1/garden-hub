// Broken twin: admits an address that was never seen.
// gdp: law unknown_never_admitted: result == 0 || known >= 1
// gdp: law self_never_admitted: result == 0 || isHub < 1
// gdp: law known_other_admitted: result == 1 || known < 1 || isHub >= 1
export function admitRecipient(known: number, isHub: number): number {
  if (isHub >= 1) return 0
  return 1
}
