import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { DamageKind } from '@axe/domain/rules5e/rules-data';

/** The kinds a roll of damage may be of, by the English name of what deals it, and that its target takes worst. */
interface KindsOpen {
  readonly name: string;
  readonly kinds: readonly DamageKind[];
  readonly worst: DamageKind;
}

/**
 * The kind of damage that whoever deals it picks, of those it may be (see `DamageRoll.type`): by itself the one whom it
 * is dealt takes worst.
 */
export function kindPicked(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  { name, kinds, worst }: KindsOpen
): DamageKind {
  const options = kinds.map((kind): AskOption => ({ id: kind, name, against: kind }));
  const about = { is: 'ways', who: attacker.id, at: target.id, name } as const;
  const pick = decide(battle, attacker, about, options, () => worst);
  return kinds.find((kind) => kind === pick) ?? worst;
}
