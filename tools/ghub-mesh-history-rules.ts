// Acceptance requires both a positive Mesh receipt and its conversation identity.
// gdp: law refusal_never_accepted: accepted >= 1 || result == 0
// gdp: law missing_id_never_accepted: hasId >= 1 || result == 0
// gdp: law positive_receipt_accepted: accepted < 1 || hasId < 1 || result == 1
export function acceptHistorySend(accepted: number, hasId: number): number {
  if (accepted < 1 || hasId < 1) return 0
  return 1
}
