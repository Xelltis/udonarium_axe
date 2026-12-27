import { ChangeDetectionStrategy, Component, computed, inject, type Signal } from '@angular/core';
import { PieceGaugeNamesService } from '@axe/application/character/piece-gauge-names.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PERF_CHARACTER_ROSTER, PERF_CHARACTER_ROSTER_CARD, perfCounters } from '@axe/core/util/perf-counters';
import { sameList } from '@axe/core/util/same-list';
import { type SideSection, tellsSides } from '@axe/domain/battle/side-sections';
import {
  buildCharacterRoster,
  type RosterCard,
  rosterGaugesOf,
  sameRosterCard,
} from '@axe/domain/character/character-roster';
import { GameCharacter } from '@axe/domain/character/game-character';
import { HIDDEN_GAUGE_STRIPES, initialOf } from '@axe/domain/character/piece-gauge';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { TurnState } from '@axe/domain/tabletop/turn-state';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** One character as the list draws it. */
export type CharacterRosterCard = RosterCard<GameCharacter>;

/** The name and the identifier the room's turn state goes by, a single object every room holds one of. */
const TURN_STATE = 'TurnState';

/**
 * The characters on the table this seat can see and name, each with its picture, its name and the
 * bars over its head, gathered by the side of the fight each stands on as the list of targets gathers
 * them (see `buildCharacterRoster`): a way to read the whole table at a glance, and to bring the view
 * to a piece by a press on its card. One waiting on a bench is left out until it comes into the scene.
 *
 * Each piece is read on its own, and the list is gathered again only where a card has changed: a piece
 * moved about the table changes nothing a card shows, so moving one leaves the list as it was.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'character-roster-panel',
  templateUrl: './character-roster-panel.component.html',
  host: { class: 'block h-full' },
  imports: [SafePipe, TranslocoModule, UiEmptyStateComponent],
})
export class CharacterRosterPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly vision = inject(VisionService);
  private readonly pieceTarget = inject(PieceTargetService);
  private readonly gaugeNames = inject(PieceGaugeNamesService);
  private readonly disclosure = inject(DisclosureService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly selection = inject(SelectionSignalService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly firstPerson = inject(FirstPersonService);
  private readonly thirdPerson = inject(ThirdPersonService);

  /** How a bar kept from this seat is filled: slanting stripes, as over the piece's head. */
  protected readonly keptStripes = HIDDEN_GAUGE_STRIPES;

  /** The card of each piece of the room, read again only as that piece, or what its card reads, changes. */
  private cards = new Map<GameCharacter, Signal<CharacterRosterCard>>();

  /**
   * The characters of the room in the order they stand in it, handed on only as one comes, goes or
   * moves in the order: the room tells of a change to the characters for more than that, as the first
   * time a piece moves after it was put down.
   */
  private readonly pieces = computed<GameCharacter[]>(
    () => {
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      return this.objectStore.getObjects<GameCharacter>(GameCharacter);
    },
    { equal: (a, b) => sameList(a, b) }
  );

  /** Whether this seat is shown what is kept back from the players, handed on only as that changes. */
  private readonly seesHidden = computed<boolean>(() => this.rolePermission.canSeeHidden());

  /**
   * Who this seat is, as whether it may read a piece's sheet turns on: its user and its role, handed
   * on only as either changes. Its cursor changes for much else, as while a move is planned or a line
   * measured on the table, which no card reads.
   */
  private readonly seat = computed<string>(() => {
    this.objectChange.trackMyCursor();
    return `${PeerCursor.myCursor?.userId ?? ''}|${PeerCursor.myRole}`;
  });

  /**
   * The sides of the fight, left, right and neither, each with the cards of the characters on the table
   * this seat is shown, in the order they stand in the room, and none left empty.
   */
  readonly sections = computed<SideSection<CharacterRosterCard>[]>(() => {
    perfCounters.bump(PERF_CHARACTER_ROSTER);
    const reader = { seesHidden: this.seesHidden() };
    const kept = new Map<GameCharacter, Signal<CharacterRosterCard>>();
    const cards = this.pieces().map((piece) => {
      const card = this.cards.get(piece) ?? this.cardOf(piece);
      kept.set(piece, card);
      return card();
    });
    this.cards = kept;
    return buildCharacterRoster(cards, reader);
  });

  /** Whether the sides are told by a heading. */
  protected readonly tellsSides = computed(() => tellsSides(this.sections()));

  /**
   * The identifier of the piece whose turn it is, or empty for none. Read from the room's turn state
   * where it stands, so that the list never makes one; one that arrives later is followed.
   */
  readonly turnHolder = computed<string>(() => {
    this.objectChange.collectionOf(TURN_STATE)();
    this.objectChange.versionOf(TURN_STATE)();
    return this.objectStore.get<TurnState>(TURN_STATE)?.currentIdentifier ?? '';
  });

  /**
   * Selects the piece of a card and brings the view to it. While the view looks out of a piece or
   * follows one, it is not taken away from there: the piece is selected alone.
   */
  press(card: CharacterRosterCard): void {
    const piece = card.piece;
    this.selection.selectObject(piece.identifier, piece.aliasName);
    if (this.firstPerson.showing() || this.thirdPerson.following()) return;
    this.tableFocus.focusOn(piece);
  }

  /**
   * How one piece stands for the list, and what its card shows, worked out again only as the piece,
   * the body it is a part of, the files, the room's names for its bars or this seat changes, and handed
   * on only where it draws differently. Whether this seat may name it is followed apart (see
   * {@link nameableOf}), so the sight worked out again as any piece walks reads each piece's sight
   * alone. A piece off the table is not asked about further, as it is not listed whatever else is
   * said of it, and neither is one waiting on a bench.
   */
  private cardOf(piece: GameCharacter): Signal<CharacterRosterCard> {
    const nameableNow = this.nameableOf(piece);
    return computed<CharacterRosterCard>(
      () => {
        perfCounters.bump(PERF_CHARACTER_ROSTER_CARD);
        this.objectChange.versionOf(piece.identifier)();
        if (piece.ridingOn !== '') this.objectChange.versionOf(piece.ridingOn)();
        this.seat();
        this.objectChange.fileVersion();
        const nameable = nameableNow();
        const name = piece.name;
        return {
          piece,
          standing: {
            onTable: piece.isOutInPlay,
            nameable,
            hiddenFromInventory: piece.hideInventory,
            side: this.pieceTarget.sideOf(piece),
          },
          name,
          initial: initialOf(name),
          image: nameable ? piece.imageFile.url : '',
          gauges: nameable
            ? rosterGaugesOf(piece.detailDataElement, this.gaugeNames.roomNames(), this.disclosure.canView(piece))
            : [],
        };
      },
      { equal: sameRosterCard }
    );
  }

  /**
   * Whether this seat may be offered a piece on the table by name, as `VisionService.mayBeNamed`
   * answers, read again as the piece, the body it is a part of, this seat or what it sees changes.
   * Never for a piece off the table or on a bench, which is not asked about.
   */
  private nameableOf(piece: GameCharacter): Signal<boolean> {
    return computed(() => {
      this.objectChange.versionOf(piece.identifier)();
      if (piece.ridingOn !== '') this.objectChange.versionOf(piece.ridingOn)();
      return piece.isOutInPlay && this.vision.mayBeNamed(piece);
    });
  }
}
