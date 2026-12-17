import type { HandOnTurns } from '@axe/application/adventure/adventure-run.service';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';

const GROUP = 'feature.dungeonRun.menu';

/**
 * The entry of the menu of a piece on an adventure saying who plays its turns: whether a hand is to play
 * a foe's, which go by themselves otherwise, or one of the party is to see to its own, which a hand plays
 * otherwise; and, where it is one of the party's to say, whether it goes quietly. Nothing for a piece of
 * no adventure, nor for a seat that has no say in it.
 */
export function buildAdventureContextMenu(
  { hand, sneaks }: { readonly hand: HandOnTurns | null; readonly sneaks: boolean | null },
  set: { readonly actsByItself: (byItself: boolean) => void; readonly sneaks: (quietly: boolean) => void },
  t: TranslateFn
): ContextMenuAction[] {
  const going = sneaks === null ? [] : [toggle('sneak', sneaks, () => set.sneaks(!sneaks), t)];
  if (!hand) return going;
  const { isFoe, actsByItself } = hand;
  const isOn = isFoe ? !actsByItself : actsByItself;
  return [toggle(isFoe ? 'byHand' : 'byItself', isOn, () => set.actsByItself(!actsByItself), t), ...going];
}

function toggle(key: string, isOn: boolean, action: () => void, t: TranslateFn): ContextMenuAction {
  return { name: `${isOn ? '☑' : '☐'} ${t(`${GROUP}.${key}`)}`, action };
}
