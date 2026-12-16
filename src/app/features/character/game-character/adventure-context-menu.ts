import type { HandOnTurns } from '@axe/application/adventure/adventure-run.service';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';

const GROUP = 'feature.dungeonRun.menu';

/**
 * The entry of the menu of a piece on an adventure saying who plays its turns: whether a hand is to play
 * a foe's, which go by themselves otherwise, or one of the party is to see to its own, which a hand plays
 * otherwise. Nothing for a piece of no adventure, nor for a seat that has no say in it.
 */
export function buildAdventureContextMenu(
  hand: HandOnTurns | null,
  setActsByItself: (byItself: boolean) => void,
  t: TranslateFn
): ContextMenuAction[] {
  if (!hand) return [];
  const { isFoe, actsByItself } = hand;
  const isOn = isFoe ? !actsByItself : actsByItself;
  return [
    {
      name: `${isOn ? '☑' : '☐'} ${t(`${GROUP}.${isFoe ? 'byHand' : 'byItself'}`)}`,
      action: () => setActsByItself(!actsByItself),
    },
  ];
}
