import { inject, Injectable } from '@angular/core';
import { CampaignMenuService } from '@axe/application/campaign/campaign-menu.service';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ResourceSliderService } from '@axe/application/character/resource-slider.service';
import { StealthService } from '@axe/application/character/stealth.service';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ShelfMenuService } from '@axe/application/shelf/shelf-menu.service';
import { EngagementZoneService, type ZoneMenuModel } from '@axe/application/tabletop/engagement-zone.service';
import { PartJoinService } from '@axe/application/tabletop/part-join.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { type RideMenuModel, RideService } from '@axe/application/tabletop/ride.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import type { SelectionMenuGroups } from '@axe/application/ui/selection-menu-groups';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { buildBulkAltitudeAction, buildBulkToggleAction } from '@axe/application/ui/tabletop-context-menu-actions';
import { Card } from '@axe/domain/card/card';
import { characterHolderOf } from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TextNote } from '@axe/domain/tabletop/text-note';
import {
  type PieceFlagRules,
  type PieceFlagToggle,
  pieceHandlingToggles,
  pieceLookToggles,
} from '@axe/features/character/game-character/piece-flag-toggles';
import {
  buildBulkDisclosureContextMenu,
  type DisclosableObject,
} from '@axe/features/disclosure/disclosure-context-menu';

const KEY = 'feature.character.contextMenu.';

type DisclosablePiece = GameCharacter | Card | DiceSymbol | TextNote;

function isDisclosablePiece(object: TabletopObject): object is DisclosablePiece {
  return (
    object instanceof GameCharacter ||
    object instanceof Card ||
    object instanceof DiceSymbol ||
    object instanceof TextNote
  );
}

/** The names of an entry for a setting that is on or off, the box put before the name as a piece's state menu puts it. */
function ticked(label: string): { on: string; off: string } {
  return { on: `☑ ${label}`, off: `☐ ${label}` };
}

/**
 * The groups the menu of a selection offers, as the menu of one piece offers each for it alone: how
 * the characters among it are shown and handled, what state they are in, and who sees and owns
 * whatever among it carries a disclosure, characters, notes, cards and dice alike. Each setting is
 * set for every one of them at once, ticked where it holds for all, filled where for some alone (see
 * `buildBulkToggleAction`), and passes over each one this seat may not change, as the menu of that one
 * would offer it nothing. Before them, the others chosen may be made parts of the one the menu was
 * opened on, and after them all of it may be put on this browser's own shelf.
 *
 * Fetched apart from the code the page starts with, and handed to the menu of a selection from the
 * composition root as `SELECTION_MENU_GROUPS`.
 */
@Injectable({ providedIn: 'root' })
export class PieceSelectionGroupsService implements SelectionMenuGroups {
  private readonly t = inject(TRANSLATE_FN);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly disclosure = inject(DisclosureService);
  private readonly inventory = inject(GameObjectInventoryService);
  private readonly pieceTarget = inject(PieceTargetService);
  private readonly cardHands = inject(CardHandsService);
  private readonly resourceSliders = inject(ResourceSliderService);
  private readonly zones = inject(EngagementZoneService);
  private readonly ride = inject(RideService);
  private readonly stealth = inject(StealthService);
  private readonly diceRoll = inject(DiceRollService);
  private readonly parts = inject(PiecePartsService);
  private readonly partJoin = inject(PartJoinService);
  private readonly names = inject(PieceNameService);
  private readonly selection = inject(SelectionSignalService);
  private readonly shelfMenu = inject(ShelfMenuService);
  private readonly campaignMenu = inject(CampaignMenuService);

  groupsFor(objects: readonly TabletopObject[], clicked: TabletopObject): ContextMenuAction[] {
    const handled = objects.filter(
      (object): object is GameCharacter => object instanceof GameCharacter && this.rolePermission.canHandle(object)
    );
    return [
      ...this.partsMenuOf(clicked, objects),
      ...this.group('handlingGroup', handled.length > 0 ? this.handlingOf(handled) : []),
      ...this.group('conditionGroup', handled.length > 0 ? this.conditionOf(handled) : []),
      ...this.group(
        'disclosureGroup',
        buildBulkDisclosureContextMenu(objects.filter(isDisclosablePiece), this.t, this.disclosure, (object) =>
          this.clearOwnerOf(object)
        )
      ),
      ...this.shelfMenu.entriesFor(objects.filter((object) => this.rolePermission.canHandle(object))),
      ...this.campaignMenu.entriesFor(objects),
    ];
  }

  /** Making the others chosen parts of the piece clicked, those of them that may be; nothing where none may. */
  private partsMenuOf(body: TabletopObject, objects: readonly TabletopObject[]): ContextMenuAction[] {
    if (!(body instanceof GameCharacter)) return [];
    const joining = objects.filter(
      (one): one is GameCharacter => one instanceof GameCharacter && this.parts.mayJoin(one, body)
    );
    if (joining.length < 1) return [];
    return [
      {
        name: this.t('feature.ride.part.joinChosen', { count: joining.length, body: this.names.shown(body) }),
        action: () => {
          this.partJoin.join(joining, body);
          this.selection.clearSelection();
        },
      },
    ];
  }

  private group(key: string, subActions: ContextMenuAction[]): ContextMenuAction[] {
    return subActions.length > 0 ? [{ name: this.t(`${KEY}${key}`), action: undefined, subActions }] : [];
  }

  /**
   * How the pieces are shown and handled: the settings a piece's menu switches, then giving them hands
   * of cards or letting go of them, showing or hiding every slider of their resources, and their height.
   */
  private handlingOf(pieces: readonly GameCharacter[]): ContextMenuAction[] {
    const rules: PieceFlagRules = {
      relist: () => this.inventory.notifyInventoryUpdate(),
      setNameHidden: this.rolePermission.canSeeHidden() ? (piece, hidden) => (piece.hideName = hidden) : undefined,
      marksNpc: PeerCursor.isMyselfGameMaster,
      setUntargetable: (piece, on) => this.pieceTarget.setUntargetable(piece, on),
    };
    const flagEntry = (toggle: PieceFlagToggle): ContextMenuAction =>
      buildBulkToggleAction(pieces, toggle.isOn, toggle.setOn, { on: this.t(toggle.on), off: this.t(toggle.off) });
    return [
      ...pieceLookToggles(rules).map(flagEntry),
      ...pieceHandlingToggles(rules).map(flagEntry),
      ...this.handsOf(pieces),
      ...this.slidersOf(pieces),
      buildBulkAltitudeAction(pieces, this.t, {
        onChanged: () => this.inventory.notifyInventoryUpdate(),
        extraActions: [
          buildBulkToggleAction(
            pieces,
            (piece) => piece.isDropShadow,
            (piece, next) => (piece.isDropShadow = next),
            {
              on: this.t('feature.tabletop.contextMenu.shadowShowOn'),
              off: this.t('feature.tabletop.contextMenu.shadowShowOff'),
            },
            { onChanged: () => this.inventory.notifyInventoryUpdate() }
          ),
        ],
      }),
    ];
  }

  /**
   * Giving a hand of cards to the pieces that may hold one and hold none, and taking the hands of those
   * holding one back, each only while no card is held in it: shown, and not to be picked, while every
   * hand held has cards in it.
   */
  private handsOf(pieces: readonly GameCharacter[]): ContextMenuAction[] {
    const holders = pieces.filter((piece) => this.cardHands.mayHoldHandFor(piece));
    const giving = holders.filter((piece) => !piece.holdsHand);
    const holding = holders.filter((piece) => piece.holdsHand);
    const letGo = holding.filter((piece) => this.cardHands.handOf(characterHolderOf(piece.identifier))().length < 1);
    return [
      ...(giving.length > 0
        ? [
            {
              name: this.t(`${KEY}holdHand`),
              action: () => {
                for (const piece of giving) this.cardHands.holdHand(piece);
                SoundEffect.play(PresetSound.sweep);
              },
            },
          ]
        : []),
      ...(holding.length > 0
        ? [
            {
              name:
                this.t(`${KEY}releaseHand`) +
                (letGo.length < holding.length ? this.t(`${KEY}releaseHandEmptyOnly`) : ''),
              enabled: letGo.length > 0,
              action: () => {
                for (const piece of letGo) this.cardHands.releaseHand(piece);
                SoundEffect.play(PresetSound.sweep);
              },
            },
          ]
        : []),
    ];
  }

  /** Showing or hiding every slider of the resources of the pieces whose sliders this seat may set. */
  private slidersOf(pieces: readonly GameCharacter[]): ContextMenuAction[] {
    const sliding = pieces.filter((piece) => this.resourceSliders.maySetAll(piece));
    if (sliding.length < 1) return [];
    return [
      {
        name: this.t(`${KEY}resourceSliders`),
        action: undefined,
        subActions: [true, false].map((shown) => ({
          name: this.t(`${KEY}resourceSliders${shown ? 'ShowAll' : 'HideAll'}`),
          action: () => {
            for (const piece of sliding) this.resourceSliders.setAll(piece, shown);
            SoundEffect.play(PresetSound.sweep);
          },
        })),
      },
    ];
  }

  /**
   * The state the pieces are in, as a piece's menu lists it (see `buildConditionContextMenu`), and as
   * silently: where the room plays engagement zones unseen, down, fallen over and held fast, fallen over
   * alone where it does not, and stealth for the pieces this seat may put in it. A piece that may not be
   * got up or laid down just now, as one that fell over in its own turn, is passed over, and falling
   * over is not to be picked while every one is such.
   */
  private conditionOf(pieces: readonly GameCharacter[]): ContextMenuAction[] {
    const zoneOf = new Map<GameCharacter, ZoneMenuModel>(pieces.map((piece) => [piece, this.zones.menuOf(piece)]));
    const rideOf = new Map<GameCharacter, RideMenuModel>(pieces.map((piece) => [piece, this.ride.menuOf(piece)]));
    const zoned = pieces.filter((piece) => zoneOf.get(piece)!.enabled);
    const mayFall = (piece: GameCharacter) => rideOf.get(piece)!.prone.refusal === null;
    const fallen: ContextMenuAction = {
      ...buildBulkToggleAction(
        pieces,
        (piece) => rideOf.get(piece)!.prone.on,
        (piece, next) => {
          if (mayFall(piece)) this.ride.setProne(piece, next);
        },
        ticked(this.t('feature.ride.menu.prone')),
        { silent: true }
      ),
      enabled: pieces.some(mayFall),
    };
    const zoneEntry = (
      key: string,
      isOn: (model: ZoneMenuModel) => boolean,
      setOn: (piece: GameCharacter, on: boolean) => void
    ): ContextMenuAction =>
      buildBulkToggleAction(zoned, (piece) => isOn(zoneOf.get(piece)!), setOn, ticked(this.t(key)), { silent: true });
    const stealthy = pieces.filter((piece) => this.stealth.mayToggle(piece));
    return [
      ...(zoned.length > 0
        ? [
            zoneEntry(
              'feature.zone.menu.unseen',
              (model) => model.unseen,
              (piece, on) => this.zones.setUnseen(piece, on)
            ),
            zoneEntry(
              'feature.zone.menu.down',
              (model) => model.down,
              (piece, on) => this.ride.setDown(piece, on)
            ),
            fallen,
            zoneEntry(
              'feature.zone.menu.held',
              (model) => model.held,
              (piece, on) => this.zones.setHeld(piece, on)
            ),
          ]
        : [fallen]),
      ...(stealthy.length > 0
        ? [
            buildBulkToggleAction(
              stealthy,
              (piece) => piece.stealth === '1',
              (piece, on) => this.stealth.set(piece, on),
              ticked(this.t(`${KEY}stealth`)),
              { silent: true }
            ),
          ]
        : []),
    ];
  }

  /** What takes the place of plainly clearing the owner of a die: showing it through the dice service. */
  private clearOwnerOf(object: DisclosableObject): (() => void) | undefined {
    return object instanceof DiceSymbol ? () => void this.diceRoll.reveal(object) : undefined;
  }
}
