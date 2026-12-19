import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * A setting of a piece that is on or off, as the menu of the piece switches it for the piece alone
 * and the menu of a selection for every piece among it.
 */
export interface PieceFlagToggle {
  /** The key of the entry's name while the setting is on. */
  readonly on: string;
  /** The key of the entry's name while the setting is off, which starts with an empty box. */
  readonly off: string;
  readonly isOn: (piece: GameCharacter) => boolean;
  readonly setOn: (piece: GameCharacter, on: boolean) => void;
}

/** What switching the settings of a piece needs of the page, and which of them the reader may switch. */
export interface PieceFlagRules {
  /** Tells the inventory's lists, which list a piece or leave it out by some of these settings. */
  readonly relist: () => void;
  /** Hides a piece's name or shows it again. Left out for one who may not see what is kept back. */
  readonly setNameHidden?: (piece: GameCharacter, hidden: boolean) => void;
  /** Whether the reader may mark a piece as a non-player one: the game master alone. */
  readonly marksNpc: boolean;
  /** Keeps a piece from every aim, or lets it be aimed at again. Left out where it is not offered. */
  readonly setUntargetable?: (piece: GameCharacter, on: boolean) => void;
}

const KEY = 'feature.character.contextMenu.';

/** The settings for how a piece is shown, in the order its menu lists them: its name, its buffs and its being a non-player one. */
export function pieceLookToggles(rules: PieceFlagRules): PieceFlagToggle[] {
  const setNameHidden = rules.setNameHidden;
  return [
    ...(setNameHidden
      ? [
          {
            on: `${KEY}hideNameOn`,
            off: `${KEY}hideNameOff`,
            isOn: (piece: GameCharacter) => piece.hideName,
            setOn: (piece: GameCharacter, on: boolean) => setNameHidden(piece, on),
          },
        ]
      : []),
    {
      on: `${KEY}hideBuffOn`,
      off: `${KEY}hideBuffOff`,
      isOn: (piece) => piece.hideBuff,
      setOn: (piece, on) => (piece.hideBuff = on),
    },
    ...(rules.marksNpc
      ? [
          {
            on: `${KEY}npcOn`,
            off: `${KEY}npcOff`,
            isOn: (piece: GameCharacter) => piece.isNpc,
            setOn: (piece: GameCharacter, on: boolean) => (piece.isNpc = on),
          },
        ]
      : []),
  ];
}

/**
 * The settings for how a piece is handled, in the order its menu lists them: being left out of the
 * inventory, taking no turn, not speaking, which the inventory's lists are told of, and being kept from
 * every aim.
 */
export function pieceHandlingToggles(rules: PieceFlagRules): PieceFlagToggle[] {
  const relisting =
    (write: (piece: GameCharacter, on: boolean) => void) =>
    (piece: GameCharacter, on: boolean): void => {
      write(piece, on);
      rules.relist();
    };
  const setUntargetable = rules.setUntargetable;
  return [
    {
      on: `${KEY}hideInventoryOn`,
      off: `${KEY}hideInventoryOff`,
      isOn: (piece) => piece.hideInventory,
      setOn: relisting((piece, on) => (piece.hideInventory = on)),
    },
    {
      on: `${KEY}noTurnOn`,
      off: `${KEY}noTurnOff`,
      isOn: (piece) => piece.noTurn,
      setOn: relisting((piece, on) => (piece.noTurn = on)),
    },
    {
      on: `${KEY}nonTalkOn`,
      off: `${KEY}nonTalkOff`,
      isOn: (piece) => piece.nonTalkFlag,
      setOn: relisting((piece, on) => (piece.nonTalkFlag = on)),
    },
    ...(setUntargetable
      ? [
          {
            on: `${KEY}untargetableOn`,
            off: `${KEY}untargetableOff`,
            isOn: (piece: GameCharacter) => piece.isUntargetable,
            setOn: (piece: GameCharacter, on: boolean) => setUntargetable(piece, on),
          },
        ]
      : []),
  ];
}
