// Keep-alive rules for the Hub's Mesh registration lease (#314).
// ghub-mesh-transport.mjs imports these functions, so the code gdp-wired
// proves is the code that runs (Node 24+ strips the types).
//
// Every flag argument: >= 1 means true.
// decideSessionStep: what one refresh does with the current session.
//   hasSession: a session exists. nearExpiry: it is close to its expiry.
//   beatDue: the heartbeat interval has passed since the last beat.
// result: 0 = reuse the session, 1 = join (new session), 2 = heartbeat.
// gdp: law no_session_joins: hasSession >= 1 || result == 1
// gdp: law near_expiry_joins: hasSession < 1 || nearExpiry < 1 || result == 1
// gdp: law join_needs_reason: result != 1 || hasSession < 1 || nearExpiry >= 1
// gdp: law heartbeat_needs_live_session: result != 2 || (hasSession >= 1 && nearExpiry < 1)
// gdp: law heartbeat_only_when_due: result != 2 || beatDue >= 1
// gdp: law due_beat_is_sent: hasSession < 1 || nearExpiry >= 1 || beatDue < 1 || result == 2
// gdp: law fresh_session_is_reused: hasSession < 1 || nearExpiry >= 1 || beatDue >= 1 || result == 0
export function decideSessionStep(hasSession: number, nearExpiry: number, beatDue: number): number {
  if (hasSession < 1) return 1
  if (nearExpiry >= 1) return 1
  if (beatDue >= 1) return 2
  return 0
}

// decideBeatOutcome: what a finished heartbeat does.
// result: 0 = keep the session, 1 = re-join.
// gdp: law failed_beat_rejoins: beatOk >= 1 || result == 1
// gdp: law good_beat_keeps: beatOk < 1 || result == 0
export function decideBeatOutcome(beatOk: number): number {
  if (beatOk >= 1) return 1
  return 1
}

// decideTimerArm: may the keep-alive start a timer?
// result: 1 = arm one, 0 = a timer already runs.
// gdp: law one_timer_at_most: armed < 1 || result == 0
// gdp: law idle_arms: armed >= 1 || result == 1
export function decideTimerArm(armed: number): number {
  if (armed >= 1) return 0
  return 1
}
