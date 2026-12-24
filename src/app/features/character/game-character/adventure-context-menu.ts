import type { HandOnTurns } from '@axe/application/adventure/adventure-run.service';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';

const GROUP = 'feature.dungeonRun.menu';

/**
 * The entry of the menu of a piece on an adventure saying who plays its turns: whether a hand is to play
 * a foe's, which go by themselves otherwise, or one of the party is to see to its own, which a hand plays
 * otherwise; and, where it is one of the party's to say, whether it goes quietly; for one sent off to another plane,
 * calling it back; for one a spell imprisons, freeing it as what is to end that has come about; for a foe that has
 * more of some things in its lair, whether it has that on the floor; for one its book leaves something of to settle,
 * where that is settled; and for one that lies dead and is to rise by itself,
 * its burial, where it takes that, and keeping it from rising; and for one of the party, giving it inspiration, and
 * whom it may hand its own on to. Nothing for a piece of no adventure, nor for a seat that has no say in it.
 */
export function buildAdventureContextMenu(
  {
    hand,
    sneaks,
    isAway,
    imprisonedTill,
    hasLair,
    maySettle,
    rises,
    mayInspire,
    handsOnTo,
  }: {
    readonly hand: HandOnTurns | null;
    readonly sneaks: boolean | null;
    readonly isAway: boolean;
    readonly imprisonedTill: string | null;
    readonly hasLair: boolean | null;
    readonly maySettle: boolean;
    readonly rises: 'unburied' | 'due' | null;
    readonly mayInspire: boolean;
    readonly handsOnTo: readonly { readonly mark: string; readonly name: string }[];
  },
  set: {
    readonly actsByItself: (byItself: boolean) => void;
    readonly sneaks: (quietly: boolean) => void;
    readonly recall: () => void;
    readonly hasLair: (isHere: boolean) => void;
    readonly settle: () => void;
    readonly bury: () => void;
    readonly quell: () => void;
    readonly inspire: () => void;
    readonly handOn: (mark: string) => void;
  },
  t: TranslateFn
): ContextMenuAction[] {
  if (isAway) return [{ name: t(`${GROUP}.recall`), action: set.recall }];
  const freeing = freeingOf(imprisonedTill, set.recall, t);
  const going = sneaks === null ? [] : [toggle('sneak', sneaks, () => set.sneaks(!sneaks), t)];
  const home = [
    ...(hasLair === null ? [] : [toggle('lair', hasLair, () => set.hasLair(!hasLair), t)]),
    ...(maySettle ? [{ name: t(`${GROUP}.settle`), action: set.settle }] : []),
  ];
  const dead = [
    ...(rises === 'unburied' ? [{ name: t(`${GROUP}.bury`), action: set.bury }] : []),
    ...(rises === null ? [] : [{ name: t(`${GROUP}.quell`), action: set.quell }]),
  ];
  const handing = handsOnTo.map(({ mark, name }) => ({ name, action: () => set.handOn(mark) }));
  const inspiring = [
    ...(mayInspire ? [{ name: t(`${GROUP}.inspire`), action: set.inspire }] : []),
    ...(handing.length > 0 ? [{ name: t(`${GROUP}.handOn`), subActions: handing }] : []),
  ];
  if (!hand) return [...freeing, ...going, ...home, ...dead, ...inspiring];
  const { isFoe, actsByItself } = hand;
  const isOn = isFoe ? !actsByItself : actsByItself;
  return [
    toggle(isFoe ? 'byHand' : 'byItself', isOn, () => set.actsByItself(!actsByItself), t),
    ...freeing,
    ...going,
    ...home,
    ...dead,
    ...inspiring,
  ];
}

/** The entry that frees one a spell imprisons, with what is to end that where its caster said; none for any other. */
function freeingOf(till: string | null, action: () => void, t: TranslateFn): ContextMenuAction[] {
  if (till === null) return [];
  return [{ name: t(`${GROUP}.${till ? 'freeAs' : 'free'}`, { words: till }), action }];
}

function toggle(key: string, isOn: boolean, action: () => void, t: TranslateFn): ContextMenuAction {
  return { name: `${isOn ? '☑' : '☐'} ${t(`${GROUP}.${key}`)}`, action };
}
