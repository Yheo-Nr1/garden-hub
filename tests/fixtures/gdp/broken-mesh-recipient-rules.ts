// Broken twin: admits an address that was never seen.
// gdp: law unknown_never_admitted: known >= 1 || result == 0
// gdp: law self_never_admitted: self < 1 || result == 0
// gdp: law known_other_admitted: known < 1 || self >= 1 || result == 1
export function admitRecipient(known: number, self: number): number {
  if (self >= 1) return 0
  return 1
}
