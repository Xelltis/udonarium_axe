/**
 * Kinds of synced thing a recording keeps out altogether: pastimes between the people at the table,
 * which are no part of the session it records.
 */
const UNRECORDED_ALIASES: ReadonlySet<string> = new Set([
  'chohan-table',
  'sicbo-table',
  'safety-line',
  'handout-role',
  'stage-plan',
]);

/**
 * Fields a recording keeps out of the kinds it does record: the bets, for the same reason, and where
 * each seat stands in the voice call, which the recording keeps as sound of its own if at all.
 */
const UNRECORDED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  PeerCursor: ['chohanBet', 'sicboBets', 'voice', 'voiceTrack', 'voiceSpeakAs', 'voiceCharacter', 'voiceRecording'],
};

/** Whether a recording keeps out every change to this kind of synced thing. */
export function isUnrecordedAlias(aliasName: string): boolean {
  return UNRECORDED_ALIASES.has(aliasName);
}

/**
 * The synced data of a thing as a recording keeps it: without the fields it keeps out of its kind,
 * and the very same data where it keeps none out.
 */
export function recordedSyncData<T extends Record<string, unknown>>(aliasName: string, syncData: T): T {
  const fields = UNRECORDED_FIELDS[aliasName];
  if (!fields || !fields.some((field) => field in syncData)) return syncData;
  const kept = { ...syncData };
  for (const field of fields) delete kept[field];
  return kept;
}
