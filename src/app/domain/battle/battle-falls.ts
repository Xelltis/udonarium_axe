import { fighterBetween } from '@axe/domain/battle/battle-fighter';
import { type FighterSource, readFighter } from '@axe/domain/battle/battle-reading';
import { Config } from '@axe/domain/peer/config';

/**
 * Reads how pieces stand before something is done to them, for which it brought down to be told
 * after: by the rule the battle stage brings a fighter down by, the room's resource falling to
 * nothing from above it, so one already down is not brought down again. What is returned answers the
 * pieces brought down by their identifiers, none where the room has the stage bring nobody down.
 * Resource commands said in chat and the remote controller's changes are both read this way.
 */
export function watchFalls(pieces: readonly FighterSource[]): () => string[] {
  const settings = Config.instance.battleSettings;
  if (!settings.defeat) return () => [];
  const rule = { enabled: true, resource: settings.defeatResource };
  const before = new Map([...new Set(pieces)].map((piece) => [piece, readFighter(piece)]));
  return () =>
    [...before]
      .filter(([piece, then]) => fighterBetween(then, readFighter(piece), rule).defeated)
      .map(([piece]) => piece.identifier);
}
