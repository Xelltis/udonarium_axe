import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import { HandQuestionsService } from '@axe/application/adventure/hand-questions.service';
import {
  type HandCarry,
  type HandList,
  type HandPicks,
  type HandTurn,
  HandTurnService,
  isSamePoint,
  NOWHERE,
} from '@axe/application/adventure/hand-turn.service';
import { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { RollShowService } from '@axe/application/adventure/roll-show.service';
import { THING_WORDS, thingName } from '@axe/application/adventure/thing-names';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { type TurnAim, type TurnAiming, TurnAimService } from '@axe/application/turn/turn-aim.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { initialOf } from '@axe/domain/character/piece-gauge';
import { fighterOf, POISED_FOR, type PoisedFor } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { type HandKeep, type HandThrough, isSameBent } from '@axe/domain/rules5e/bent-keys';
import { compassOf, type CompassWay, headingTo } from '@axe/domain/rules5e/compelled';
import { isSeeking, quarryOfWay } from '@axe/domain/rules5e/finding';
import type { HandUse, Prospect } from '@axe/domain/rules5e/hand';
import { thingsToName } from '@axe/domain/rules5e/hand-things';
import { loreOf } from '@axe/domain/rules5e/hunters-lore';
import { isTouching } from '@axe/domain/rules5e/identifying';
import { trulyOf } from '@axe/domain/rules5e/own-shapes';
import type { Curable } from '@axe/domain/rules5e/rules-data';
import { TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import { keeperNamed } from '@axe/domain/rules5e/spells-in-things';
import { readCallWay } from '@axe/domain/rules5e/summons';
import { walkOf } from '@axe/domain/rules5e/wearing';
import { BendChipsComponent } from '@axe/features/dungeon-run/bend-chips/bend-chips.component';
import {
  DeedPeekComponent,
  type PeekPlace,
  peekPlaceFor,
} from '@axe/features/dungeon-run/deed-tile/deed-peek.component';
import { deedPicture } from '@axe/features/dungeon-run/deed-tile/deed-picture';
import { DeedTileComponent } from '@axe/features/dungeon-run/deed-tile/deed-tile.component';
import { HandMarksService } from '@axe/features/dungeon-run/hand-marks.service';
import { HandPressService, type HandSpot } from '@axe/features/dungeon-run/hand-press.service';
import { HealSharesComponent } from '@axe/features/dungeon-run/heal-shares/heal-shares.component';
import { HeightChipsComponent } from '@axe/features/dungeon-run/height-chips/height-chips.component';
import { QuestionChipsComponent } from '@axe/features/dungeon-run/question-chips/question-chips.component';
import { calledFormsOf, calledKindsOf } from '@axe/features/dungeon-run/turn-hand-band/called-forms';
import { formLine, hpOfForm, ownShapeLine } from '@axe/features/dungeon-run/turn-hand-band/form-words';
import {
  type HandSpread,
  type HandTile,
  nameOfUse,
  NOTHING_SPREAD,
  type SayOfHand,
  slotName,
  type SpellTile,
  spreadOf,
  takesAside,
  toldOfTile,
} from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';
import { isKeptWay, keptChipsOf } from '@axe/features/dungeon-run/turn-hand-band/kept-ways';
import { loreLine } from '@axe/features/dungeon-run/turn-hand-band/lore-words';
import { pickedFormsOf, pickedHowsOf } from '@axe/features/dungeon-run/turn-hand-band/picked-forms';
import { placesSaidOf } from '@axe/features/dungeon-run/turn-hand-band/places-words';
import { wayHeadOf } from '@axe/features/dungeon-run/turn-hand-band/way-heads';
import { WallChipsComponent } from '@axe/features/dungeon-run/wall-chips/wall-chips.component';
import { wallSaidOf } from '@axe/features/dungeon-run/wall-chips/wall-words';
import { WaterChipsComponent } from '@axe/features/dungeon-run/water-chips/water-chips.component';
import { WayTipComponent } from '@axe/features/dungeon-run/way-tip/way-tip.component';
import { FacePictureDirective } from '@axe/ui/directives/face-picture.directive';
import { FadedEndsDirective } from '@axe/ui/directives/faded-ends.directive';
import { FootBandDirective } from '@axe/ui/directives/foot-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** The lists there are besides what stands in the row, in the order they are opened from there. */
const HAND_LISTS: readonly HandList[] = ['spells', 'items'];

/** What opens a list. */
interface ListTile {
  readonly what: HandList;
  readonly name: string;
  readonly picture: string;
  /** Whether there is anything in it that can be done. */
  readonly isReady: boolean;
  /** Whether what has been taken up came out of it. */
  readonly isArmed: boolean;
}

/** The tile being told of, or the one there is to choose, and where that stands. */
interface Peeked {
  readonly key: string;
  readonly place: PeekPlace;
}

/** Somebody what has been taken up may be turned on, and what that is likely to come to. */
interface TargetChip {
  readonly who: string;
  /** The identifier of their piece. */
  readonly piece: string;
  readonly name: string;
  readonly cells: number;
  readonly aim: TurnAim;
}

/** What a store of healing may end for the one it is turned on, as it is offered to be chosen. */
interface CureChip {
  readonly name: Curable;
  readonly said: string;
  /** The points that ending all there is of it costs. */
  readonly price: number;
  readonly isOn: boolean;
  /** Whether the store pays for it on top of those chosen. */
  readonly isPaid: boolean;
}

/** Somebody picked out for the rays or darts of a spell, with how many of them go at it. */
interface ShotChip {
  readonly who: string;
  readonly name: string;
  readonly count: number;
  /** Whether one more may go at it, out of another’s, and one fewer. */
  readonly isMore: boolean;
  readonly isLess: boolean;
}

/** What is to be drawn out of a store of healing for the one pressed, as it is laid out to be chosen. */
interface PoolChoice {
  readonly who: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly amount: number;
  readonly most: number;
  readonly cures: readonly CureChip[];
  readonly store: number;
  /** What is left in the store once it is drawn on. */
  readonly left: number;
  /** Whether anything is drawn on it at all. */
  readonly isAny: boolean;
}

/** What is told beside the pointer of what it points at. */
interface HandTip {
  readonly spot: HandSpot;
  readonly title: string;
  readonly lines: readonly string[];
  readonly isDaring: boolean;
  /** Whether it asks whether to walk where the piece was put down, with buttons for either. */
  readonly isAsking: boolean;
  /** What there is to beware of besides, where there is anything. */
  readonly warning?: string;
}

/**
 * What a hand plays a turn from, drawn over the foot of the table with nothing behind it: who is up, what is
 * left to walk, a picture for everything there is to do, and the ending of the turn. What has been taken up
 * stands out in the row, with what there is to do next over it. With no fight on it is what somebody of the party casts
 * and does of its own, told with the time that takes, and the faces of the others who may in place of what is left of
 * a turn.
 *
 * Whom it is turned on is chosen among the faces of the turn order or on the table. Only those who have no
 * face there, being in no fight yet or the turn order being put away, are laid out here to be chosen.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'turn-hand-band',
  templateUrl: './turn-hand-band.component.html',
  host: { class: 'contents' },
  imports: [
    NgTemplateOutlet,
    BendChipsComponent,
    FootBandDirective,
    HealSharesComponent,
    HeightChipsComponent,
    WallChipsComponent,
    DeedPeekComponent,
    DeedTileComponent,
    FacePictureDirective,
    FadedEndsDirective,
    FormsModule,
    TableToolDirective,
    SafePipe,
    TranslocoModule,
    QuestionChipsComponent,
    WaterChipsComponent,
    WayTipComponent,
  ],
  providers: [HandMarksService, HandPressService],
})
export class TurnHandBandComponent {
  protected readonly hand = inject(HandTurnService);
  private readonly rolls = inject(RollShowService);
  private readonly adventure = inject(AdventureRunService);
  private readonly aims = inject(TurnAimService);
  private readonly press = inject(HandPressService);
  private readonly dock = inject(PanelDockService);
  protected readonly walls = inject(HandWallService);
  protected readonly puts = inject(HandPlacesService);
  protected readonly questions = inject(HandQuestionsService);
  private readonly t = inject(TRANSLATE_FN);

  /** What somebody goes by, or a thing that may be struck, by their mark. */
  protected readonly nameOf = (who: string): string => this.nameOfPiece(who);
  protected readonly zIndex = Z_TABLE_BANDS;
  /** What an enemy may be waited for to do, for something got ready to be done then. */
  protected readonly triggers = POISED_FOR;
  protected readonly endPicture = deedPicture('end');
  protected readonly scrollPicture = deedPicture('scroll');
  protected readonly turn = this.hand.laidOut;
  protected readonly armed = this.hand.armed;
  /** Whether it makes way for the dice of what was asked for, which fall where it stands. */
  protected readonly givesWay = computed(() => this.hand.isBusy() && this.rolls.show() !== null);
  private readonly say: SayOfHand = (key, params = {}) => this.t(`feature.dungeonRun.hand.${key}`, params);

  /** Everything there is to do in the turn, as it is drawn. */
  protected readonly spread = computed<HandSpread>(() => {
    const turn = this.turn();
    return turn ? spreadOf(turn, this.say, this.hand.isPoising()) : NOTHING_SPREAD;
  });
  private readonly spells = computed(() => [
    ...this.spread().spells.flatMap(({ tiles }) => tiles),
    ...this.spread().afterHit,
  ]);
  /** The spells that may be cast now immediately after the hit just struck. */
  protected readonly afterHit = computed(() => this.spread().afterHit.filter(({ isReady }) => isReady));
  /** The name of what the hit just struck, on which a spell cast immediately after it is cast. */
  protected readonly struck = computed(() => {
    const use = this.afterHit()[0]?.use;
    return use?.struck === undefined ? '' : this.nameOfPiece(use.struck);
  });
  /** The list that is out over the rest: the spells, or what the party carries. */
  protected readonly listing = signal<HandList | null>(null);
  /** What opens a list, which shows in its place what has been taken up out of it. */
  protected readonly lists = computed<readonly ListTile[]>(() => {
    const tiles = { spells: this.spells(), items: this.spread().items };
    return HAND_LISTS.filter((what) => tiles[what].length > 0).map((what): ListTile => {
      const armedTile = tiles[what].find((tile) => this.isArmed(tile));
      return {
        what,
        name: armedTile?.name ?? this.say(what),
        picture: armedTile?.picture ?? deedPicture(what),
        isReady: tiles[what].some(({ isReady }) => isReady),
        isArmed: armedTile !== undefined,
      };
    });
  });

  protected readonly cellsLeft = computed(() => cellsOf(this.turn()?.feet ?? 0));
  /** The cells it may walk in a turn, each of them to be walked yet or not: more than that where it dashed. */
  protected readonly steps = computed<readonly boolean[]>(() => {
    const left = this.cellsLeft();
    const creature = this.turn()?.current.fighter.creature;
    const whole = creature ? cellsOf(walkOf(creature)) : 0;
    return Array.from({ length: Math.max(left, whole) }, (_, at) => at < left);
  });

  /** What a turn has to spend besides its feet, and whether it still has it. */
  protected readonly tokens = computed(() => {
    const spent = this.turn()?.current.fighter.spent;
    return (['action', 'bonus'] as const).map((key) => {
      const isReady = spent?.[key] !== true;
      const name = this.say(key);
      return { key, name, isReady, said: this.say(isReady ? 'ready' : 'spent', { what: name }) };
    });
  });
  /** Whether there is nothing left to do but to be done. */
  protected readonly isDone = computed(() => {
    const turn = this.turn();
    return turn !== null && !turn.isAside && turn.uses.every(({ isReady }) => !isReady);
  });

  /** Who is up, as the one whose turn it is stands at the head of the band. */
  protected readonly face = computed(() => {
    const piece = this.turn()?.current.piece;
    return piece ? { name: piece.name, image: piece.imageFile.url, initial: initialOf(piece.name) } : null;
  });

  /** Those of the party who may be laid out in place of one another with no fight on, whoever is among them. */
  protected readonly casters = computed(() => {
    const turn = this.turn();
    return (turn?.casters ?? []).map(({ mark, piece: { name, imageFile } }) => ({
      mark,
      name,
      image: imageFile.url,
      initial: initialOf(name),
      isOn: mark === turn!.current.mark,
    }));
  });

  /** The time and the gold what has been taken up takes with no fight on, or nothing in one. */
  protected readonly takes = computed(() => {
    const turn = this.turn();
    const armed = this.armed();
    return turn?.isAside && armed ? takesAside(turn, armed, this.say) : '';
  });

  protected readonly armedName = computed(() => {
    const turn = this.turn();
    const armed = this.armed();
    return turn && armed ? nameOfUse(turn, armed, this.say, true) : '';
  });

  /** What has been taken up, where it may be done more ways than one or at more than one level. */
  private readonly armedTile = computed<SpellTile | undefined>(() => {
    const { own, items, plain } = this.spread();
    const several = [...own, ...items, ...plain].filter((tile): tile is SpellTile => 'ways' in tile);
    return [...this.spells(), ...several].find((tile) => this.isArmed(tile));
  });

  /**
   * The levels what has been taken up may be cast at, or how many charges may go into it, where there is more than the
   * one, or where the one is not the level it is written at or takes no slot, being cast as a ritual.
   */
  protected readonly armedLevels = computed<readonly HandUse[]>(() => {
    const spell = this.armedTile();
    if (!spell) return [];
    const { way, as } = this.armed() ?? {};
    const ready = spell.ways.filter((one) => one.isReady && one.way === way && one.as === as);
    const isPlain = !ready[0]?.ritual && (ready[0]?.slot ?? spell.level) === spell.level;
    return ready.length > 1 || !isPlain ? ready : [];
  });

  /** The ways what has been taken up may be cast, at the level it is to be cast at, where there are several. */
  protected readonly armedWays = computed<readonly HandUse[]>(() => {
    const spell = this.armedTile();
    const armed = this.armed();
    if (!spell || !armed) return [];
    const isAsDear = ({ slot, charges }: HandUse): boolean =>
      slot === armed.slot && charges?.count === armed.charges?.count;
    return spell.ways.filter((one) => one.isReady && one.as === armed.as && isAsDear(one) && one.way !== undefined);
  });

  /** Whether there is a level or a way to choose for what has been taken up. */
  private readonly isSeveralWays = computed(() => this.armedLevels().length > 1 || this.armedWays().length > 1);

  /** What the ways of what has been taken up are a choice of (see `wayHeadOf`). */
  protected readonly wayHead = computed(() => {
    if (this.armed()?.isForm) return this.say('wayHeads.form');
    if (isSeeking(this.armed()?.way ?? '')) return this.say('wayHeads.sought');
    if (isTouching(this.armed()?.way ?? '')) return this.say('wayHeads.touched');
    if (isKeptWay(this.armed() ?? {})) return this.say('wayHeads.kept');
    const head = wayHeadOf(this.armedWays().map(({ way }) => way));
    return head ? this.say(`wayHeads.${head}`) : '';
  });

  /**
   * What is chosen out of a list, of the ways of what has been taken up: the shapes whoever does it may take by it, each
   * with what it is good for, the creatures it may look for, or the spells it may keep.
   */
  protected readonly armedForms = computed<readonly { key: string; said: string }[]>(() => {
    const { board, current } = this.turn() ?? {};
    if (isSeeking(this.armed()?.way ?? '') || isTouching(this.armed()?.way ?? '')) {
      return this.armedWays().map((use) => ({ key: use.key, said: this.wayNameOf(use) }));
    }
    if (board && isKeptWay(this.armed() ?? {})) {
      return this.armedWays()
        .filter(isKeptWay)
        .map(({ key, way = '' }) => ({ key, said: board.words.way(way) }));
    }
    if (!board || !current || !this.armed()?.isForm) return [];
    const { battle, words } = board;
    const armed = this.armed()!;
    const ways = this.armedWays();
    const forms = armed.form ? pickedFormsOf(ways, armed) : armed.isCalled ? calledFormsOf(ways, armed) : ways;
    return forms.flatMap((use) => {
      const { key, way = '', form: id = way, isOwnShape, isCalled } = use;
      const own = isOwnShape ? trulyOf(current.fighter) : way === TRUE_SHAPE ? current.fighter.unshaped : undefined;
      if (own) return [{ key, said: ownShapeLine(own, way, words, this.say) }];
      const form = battle.bestiary?.of(isCalled ? readCallWay(id) : { id });
      return form ? [{ key, said: formLine(form, hpOfForm(use), words, this.say) }] : [];
    });
  });

  /**
   * The ways to choose from as chips: all there are of what has been taken up, but where a shape is chosen out of a list,
   * the kinds alone that one it calls up may be of, or the ways of the spell itself; and one alone for keeping another
   * spell, whichever that is.
   */
  protected readonly wayChips = computed<{ head: string; ways: readonly HandUse[] }>(() => {
    const armed = this.armed();
    if (armed && this.armedWays().some(isKeptWay))
      return { head: this.say('wayHeads.symbol'), ways: keptChipsOf(this.armedWays(), armed) };
    if (!armed || this.armedForms().length < 1) return { head: this.wayHead(), ways: this.armedWays() };
    if (armed.form) {
      const ways = pickedHowsOf(this.armedWays(), armed);
      return { head: this.say(`wayHeads.${wayHeadOf(ways.map(({ how }) => how)) ?? 'turning'}`), ways };
    }
    const ways = armed.isCalled ? calledKindsOf(this.armedWays(), armed) : [];
    return { head: this.say('wayHeads.spirit'), ways };
  });

  /** Those it may be turned on, the nearest first, and after them those only reached by drawing a blow. */
  protected readonly targets = computed<readonly TargetChip[]>(() =>
    this.hand
      .prospects()
      .map((prospect) => ({
        who: prospect.who,
        piece: this.pieceOf(prospect.who)?.identifier ?? '',
        name: this.nameOfPiece(prospect.who),
        cells: cellsOf(prospect.feet),
        aim: this.aimOf(prospect),
      }))
      .sort((a, b) => Number(a.aim.isDaring) - Number(b.aim.isDaring) || a.cells - b.cells)
  );

  /**
   * Those of them who have no face in the turn order to be chosen by, and of the things there are to strike those most
   * worth it (see `thingsToName`), the others being pressed where they are.
   */
  protected readonly faceless = computed(() => {
    const faces = this.aims.faces();
    const turn = this.turn();
    const hidden = this.targets().filter(({ piece }) => !faces.has(piece));
    if (!turn) return hidden;
    const named = thingsToName(
      turn.battle,
      turn.current.fighter,
      hidden.map(({ who }) => who)
    );
    return hidden.filter(({ who }) => named.includes(who));
  });

  /** Whom what is put at a place would take in as it is pointed now, in a line, or null for nowhere. */
  protected readonly caught = computed<{ readonly said: string; readonly isOfFriends: boolean } | null>(() => {
    const taken = this.hand.taken() ?? this.placesTaken();
    if (!taken || taken.comes) return null;
    const caught = taken.caught.filter(({ isBeyond }) => !isBeyond);
    const friends = caught.filter(({ isFriend }) => isFriend).length;
    const foes = caught.length - friends;
    const key = taken.strikes
      ? caught.length > 0
        ? 'inStrike'
        : 'inStrikeNone'
      : friends > 0
        ? 'caught'
        : foes > 0
          ? 'caughtFoes'
          : 'caughtNone';
    return { said: this.say(key, { foes, friends }), isOfFriends: friends > 0 };
  });

  /** What is told of the wall being laid (see `HandWallService`), or null while none is. */
  protected readonly wall = computed(() => wallSaidOf(this.walls, this.nameOf, this.say));
  /** What is told of the places being put one by one (see `HandPlacesService`), or null while none are. */
  protected readonly places = computed(() => placesSaidOf(this.puts, this.say));

  /** What those places take in as they are, for a spell that does anything to those in them; null before there is any. */
  private readonly placesTaken = computed(() => {
    const so = this.puts.so();
    return so && so.what !== 'light' && this.puts.points().length > 0 ? so.taken : null;
  });

  /** The one pressed once, on whom what has been taken up is turned at the next press. */
  protected readonly pressed = computed(() => {
    const { who } = this.press.pressed();
    return this.targets().find((one) => one.who === who) ?? null;
  });

  /**
   * How many rays or darts of what has been taken up go at each of those picked out, as shared out so far (see
   * `HandTurnService.shots`), and whether they may get one more or one fewer; null where it has none to share out.
   */
  protected readonly shots = computed<readonly ShotChip[] | null>(() => {
    const shots = this.hand.shots();
    if (!shots) return null;
    return [...shots].map(([who, count]) => ({
      who,
      name: this.nameOfPiece(who),
      count,
      isMore: this.hand.mayShareAnew(who, 1),
      isLess: this.hand.mayShareAnew(who, -1),
    }));
  });

  /**
   * What is to be drawn out of a store of healing for the one pressed, where what has been taken up heals out of
   * one: how many points, and which of their conditions to end.
   */
  protected readonly pool = computed<PoolChoice | null>(() => {
    const turn = this.turn();
    const pressed = this.pressed();
    const drawn = pressed && this.hand.drawOf(pressed.who);
    const target = pressed && turn ? fighterOf(turn.battle, pressed.who) : undefined;
    if (!turn || !drawn || !target) return null;
    const { amount, most, store, each } = drawn;
    const cures = drawn.endable.map(({ name, price }): CureChip => {
      const isOn = drawn.cures.includes(name);
      return { name, said: turn.board.words.curable(name), price, isOn, isPaid: isOn || each <= most };
    });
    const left = most - amount;
    const isAny = amount + drawn.cures.length > 0;
    return { who: target.id, hp: target.hp, maxHp: target.maxHp, amount, most, cures, store, left, isAny };
  });

  /**
   * Where what has been taken up would carry off what of the one pressed, as chosen so far (see
   * `HandTurnService.carryOf`), as it is told: the weapons of theirs to choose among, under whose they are, what is
   * carried how far, or where to press for that, and how high they may be lifted there and whether they are to be;
   * null where it carries nothing off.
   */
  protected readonly carry = computed(() => {
    const pressed = this.pressed();
    const turn = this.turn();
    const carry = pressed && turn ? this.hand.carryOf(pressed.who) : null;
    if (!pressed || !turn || !carry) return null;
    const { words } = turn.board;
    const chips = carry.weapons.map((name) => ({ name, said: words.action(name), isOn: name === carry.item }));
    const what = carry.item ? words.action(carry.item) : '';
    return {
      chips,
      whose: this.say('carry.whose', { name: pressed.name }),
      said: this.carrySaid(carry, what),
      lift: carry.lift > 0 ? { said: this.say('carry.lift', { up: carry.lift }), isOn: carry.isLifted } : null,
      isReady: carry.cell !== null,
    };
  });

  /**
   * Whom what has been taken up, put at the cell pressed, is cast on of those its area catches, as picked so far
   * (see `HandTurnService.picksAt`), as it is told: how many may be picked, a chip for each, and how many are on;
   * null where nothing is put down or its caster picks nobody.
   */
  protected readonly picks = computed(() => {
    const { cell } = this.press.pressed();
    const picks = cell === null ? null : this.hand.picksAt(cell);
    return cell === null || !picks ? null : { cell, ...this.picksSaid(picks) };
  });

  /** The same of what it catches at the places put one by one, or null before anybody is caught there. */
  protected readonly placePicks = computed(() => {
    const picks = this.puts.picks();
    return picks && picks.ones.length > 0 ? this.picksSaid(picks) : null;
  });

  /**
   * The cell the button turns what has been taken up on: the one pointed at, or that of its caster where it is
   * turned on about them; null where it may not be turned on there, as it may not be put there, or as nobody is
   * picked of whom it catches where it is cast on those picked.
   */
  protected readonly here = computed(() => {
    const at = this.armed()?.asks === 'around' ? this.turn()?.current.fighter.at : this.hand.pointed().cell;
    if (at === undefined || at === null || !this.hand.takenAt(at)) return null;
    return this.hand.picksAt(at)?.isReady === false ? null : at;
  });

  /** The way those a spell compels are pointed now, as what points them is turned on a cell, or nothing. */
  protected readonly toward = computed(() => {
    const turn = this.turn();
    const at = this.here();
    if (!turn || at === null || !this.armed()?.steers) return '';
    const heading = headingTo(turn.battle, turn.current.fighter, at);
    return heading === undefined ? '' : this.say('toward', { way: this.compassName(compassOf(heading)) });
  });

  /** What compels the one whose turn it is to move some way, and which, or nothing (see `HandTurn.compelled`). */
  protected readonly compelled = computed(() => {
    const turn = this.turn();
    if (!turn?.compelled) return '';
    const { spell, way } = turn.compelled;
    return this.say('compelled', { spell: turn.board.words.spell(spell), way: this.compassName(way) });
  });

  /** What the one whose turn it is knows of whoever is under its mark, and who that is, or null (see `loreOf`). */
  protected readonly lore = computed(() => {
    const turn = this.turn();
    const lore = turn && !turn.isAside ? loreOf(turn.battle, turn.current.fighter) : null;
    if (!turn || !lore) return null;
    const head = this.say('lore.head', { name: this.nameOfPiece(lore.who) });
    return { head, said: loreLine(lore, turn.board.words, this.say) };
  });

  /** What there is to do next with what has been taken up. */
  protected readonly hint = computed(() => {
    if (!isSamePoint(this.press.pressed(), NOWHERE)) return 'feature.dungeonRun.hand.again';
    const asks = this.armed()?.asks;
    if (this.hand.isPoising()) {
      const where = this.armed()?.sort === 'plain' ? 'whither' : 'where';
      return asks === 'place' ? `feature.dungeonRun.hand.poise.${where}` : '';
    }
    const hints = {
      place: 'choosePlace',
      wall: '',
      places: '',
      around: 'choosePlace',
      ally: 'chooseAlly',
      foe: 'chooseWhom',
      anyone: 'chooseWhom',
      hit: 'afterHit',
      poise: '',
      nothing: this.armed() && this.isSeveralWays() ? 'chooseWay' : '',
    };
    const isAlone = (asks === 'foe' || asks === 'ally' || asks === 'anyone') && this.targets().length < 1;
    if (this.armed()?.alone) return `feature.dungeonRun.hand.${isAlone ? 'nobodyAlong' : 'chooseAlong'}`;
    if (isAlone) return `feature.dungeonRun.hand.${this.turn()?.isAside ? 'aside.nobody' : 'nobody'}`;
    const next = hints[asks ?? 'nothing'];
    return next && `feature.dungeonRun.hand.${next}`;
  });

  /**
   * What is told beside the pointer. A finger on somebody has none: it would cover what little of the table
   * a phone shows, and says no more than the band does, where they are lit up.
   */
  protected readonly tip = computed<HandTip | null>(() => {
    const spot = this.press.spot();
    const turn = this.turn();
    if (!spot || !turn) return null;
    const offered = this.hand.offered();
    if (offered !== null) return { ...this.walkTip(spot, turn, offered), isAsking: true };
    const wall = this.wall();
    if (wall) {
      const lines = [wall.size, wall.caught].filter((line) => line !== '');
      if (lines.length < 1 && wall.stop === '') return null;
      return { spot, title: this.armedName(), lines, isDaring: false, isAsking: false, warning: wall.stop };
    }
    const places = this.places();
    if (places)
      return {
        spot,
        title: this.armedName(),
        lines: [places.count],
        isDaring: false,
        isAsking: false,
        warning: places.stop,
      };
    const { who, cell } = this.hand.pointed();
    const prospect = this.hand.prospects().find((one) => one.who === who);
    if (prospect) {
      if (spot.isFinger) return null;
      const lines = [this.oddsOf(prospect), ...this.coverOf(prospect)];
      if (prospect.feet > 0) lines.push(this.say('walks', { cells: cellsOf(prospect.feet) }));
      return { spot, title: this.nameOfPiece(prospect.who), lines, isDaring: prospect.isDaring, isAsking: false };
    }
    const caught = this.caught();
    if (caught) return { spot, title: this.armedName(), lines: [caught.said], isDaring: false, isAsking: false };
    if (this.armed() || cell === null || cell === turn.current.fighter.at) return null;
    if (turn.reach.cells.includes(cell)) return { ...this.walkTip(spot, turn, cell), isAsking: false };
    if (!this.press.isCarrying()) return null;
    const lines = [this.t('feature.dungeonRun.carry.goesBack')];
    return { spot, title: this.t('feature.dungeonRun.carry.tooFar'), lines, isDaring: false, isAsking: false };
  });

  /** Walks the way asked about, where the piece was put down. */
  protected takeOffer(): void {
    this.hand.takeOffer();
  }

  /** Drops the walk asked about, the piece staying where it stood. */
  protected dropOffer(): void {
    this.hand.putDown();
  }

  private readonly peeked = signal<Peeked | null>(null);
  /** The tile pointed at, or the one there is to choose, with what is told of it. */
  protected readonly peek = computed(() => {
    const peeked = this.peeked();
    const turn = this.turn();
    if (!peeked || !turn) return null;
    const { key: at, place } = peeked;
    const { own, items, plain } = this.spread();
    const target = this.targets().find(({ who }) => `target-${who}` === at);
    if (target) return { place, name: target.name, lines: target.aim.told };
    const tile = [...own, ...items, ...plain, ...this.spells()].find(({ key }) => key === at);
    return tile ? { place, name: tile.name, lines: toldOfTile(turn, tile, this.say) } : null;
  });

  /** The same for the faces of the turn order, while what has been taken up waits for whom to be turned on. */
  private readonly aiming = computed<TurnAiming | null>(() => {
    const turn = this.turn();
    if (!turn || !this.armed() || this.hand.isBusy()) return null;
    const marks = new Map(turn.board.cast.map(({ mark, piece }) => [piece.identifier, mark]));
    const at = (identifier: string | null) => (identifier === null ? null : (marks.get(identifier) ?? null));
    return {
      targets: new Map(this.targets().map(({ piece, aim }) => [piece, aim])),
      press: (identifier) => this.press.press({ who: at(identifier), cell: null }, false),
      point: (identifier) => this.point(at(identifier)),
    };
  });

  /** Whose turn it is, what has been taken up in it and which list was asked for, as one word that changes as any does. */
  private readonly atHand = computed(
    () => `${this.turn()?.current.mark}/${this.armed()?.key ?? ''}/${this.hand.isBusy()}/${this.hand.led()}`
  );

  constructor() {
    inject(HandMarksService);
    effect(() => this.aims.set(this.aiming()));
    inject(DestroyRef).onDestroy(() => this.aims.set(null));
    effect(() => {
      this.atHand();
      untracked(() => this.putAway());
    });
  }

  /** Lays out what another of the party casts and does with no fight on. */
  protected callFor(mark: string, event: Event): void {
    event.stopPropagation();
    if (mark !== this.turn()?.current.mark) this.hand.callFor(mark);
  }

  /** Takes up what a tile is of, or has the one whose turn it is get up; what cannot be done is left alone. */
  protected pressTile({ use }: HandTile, event: Event): void {
    event.stopPropagation();
    this.peeked.set(null);
    if (use) this.hand.choose(use);
    else this.hand.stand();
  }

  /** The key of the way of doing what has been taken up that has it take the shape it is to take. */
  protected readonly armedForm = computed(() => this.armedWays().find((one) => this.isTakenUp(one))?.key ?? '');

  /** Has what has been taken up take the shape of another creature, by the key of that way of doing it. */
  protected takeForm(key: string): void {
    const way = this.armedWays().find((one) => one.key === key);
    if (way && !this.isTakenUp(way)) this.hand.chooseInstead(way);
  }

  protected castAt(level: HandUse, event: Event): void {
    event.stopPropagation();
    if (!this.isTakenUp(level)) this.hand.chooseInstead(level);
  }

  /** Has the spell that has been taken up cast into a guardian for that to hold it, or cast as it is again. */
  protected keepIt({ key }: HandKeep, event: Event): void {
    event.stopPropagation();
    this.hand.bend(key);
  }

  /** What the guardian a spell may be cast into goes by, or the thing it may be, with whoever wears that. */
  protected keepName({ guardian }: HandKeep): string {
    const kept = keeperNamed(guardian);
    if (!kept) return this.nameOfPiece(guardian);
    const what = this.turn()?.board.words.action(kept.name) ?? '';
    return this.say('keptBy', { who: this.nameOfPiece(kept.wearer), what });
  }

  /** Has the spell that has been taken up cast from the space of another, or from its caster's own again. */
  protected castFrom({ key }: HandThrough, event: Event): void {
    event.stopPropagation();
    this.hand.bend(key);
  }

  /** What the one a spell may be cast from the space of goes by. */
  protected throughName({ who }: HandThrough): string {
    return this.nameOfPiece(who);
  }

  /** Whether a level or a way is the one what has been taken up is to be cast at, whatever ways it is bent. */
  protected isTakenUp({ key }: HandUse): boolean {
    const armed = this.armed();
    return armed !== null && isSameBent(key, armed.key);
  }

  protected openList({ what, isReady }: ListTile, event: Event): void {
    event.stopPropagation();
    if (isReady) this.listing.update((now) => (now === what ? null : what));
  }

  /** Whether what a tile is of is what has been taken up, at whatever level it is to be cast. */
  protected isArmed(tile: HandTile): boolean {
    const key = this.armed()?.key;
    if (key === undefined) return false;
    return 'ways' in tile ? (tile as SpellTile).ways.some((way) => isSameBent(way.key, key)) : tile.use?.key === key;
  }

  /** What a tile is called by whoever hears the screen read. */
  protected labelOf({ name, isBonus, count, note }: HandTile): string {
    const more = [isBonus ? this.say('bonus') : '', count === null ? '' : this.say('uses', { count }), note];
    return [name, ...more].filter((one) => one !== '').join(' ');
  }

  /** Tells of what a pointer has come over, or the keys have come to. */
  protected tellOf(key: string, event: PointerEvent | FocusEvent): void {
    const place = peekPlaceFor(event, this.dock.tableRange());
    if (place) this.peeked.set({ key, place });
  }

  protected onOverTarget(who: string, event: PointerEvent): void {
    this.point(who);
    this.tellOf(`target-${who}`, event);
  }

  protected leaveTarget(): void {
    this.point(null);
    this.leave();
  }

  protected pressTarget(who: string, event: Event): void {
    event.stopPropagation();
    this.leave();
    this.press.press({ who, cell: null }, false);
  }

  /** What is carried off how far, where it is put, or where to press for it, the most it may be carried told. */
  private carrySaid({ lifts, feet }: HandCarry, what: string): string {
    if (feet === null)
      return lifts ? this.say('carry.whither', { feet: this.armed()?.carries?.feet ?? 0 }) : this.say('carry.where');
    if (lifts) return feet > 0 ? this.say('carry.moved', { feet }) : this.say('carry.stays');
    return feet > 0 ? this.say('carry.to', { what, feet }) : this.say('carry.down', { what });
  }

  protected slotNameOf(use: HandUse): string {
    return slotName(use, this.say);
  }

  /** The name of a way a spell is cast: of the ability or the condition it is about, or one of its own. */
  protected wayNameOf(use: HandUse): string {
    const { calls: count } = use;
    const way = this.plainWayNameOf(use);
    return count === undefined ? way : this.say('way.several', { way, count });
  }

  private plainWayNameOf({ way = '', how, isCalled }: HandUse): string {
    if (how) return this.say(`way.${how}`);
    if (isKeptWay({ way })) return this.say('way.stored');
    const { type } = isCalled ? readCallWay(way) : {};
    if (type) return this.turn()?.board.words.way(type) ?? '';
    const quarry = quarryOfWay(way);
    if (typeof quarry === 'object' && 'one' in quarry) return this.nameOfPiece(quarry.one);
    if (typeof quarry === 'object' && 'arm' in quarry && quarry.of !== undefined)
      return this.turn()?.board.words.sought(quarry, this.nameOfPiece(quarry.of)) ?? '';
    return this.turn()?.board.words.way(way) ?? this.say(`way.${way}`);
  }

  protected point(who: string | null): void {
    this.hand.point(who === null ? NOWHERE : { who, cell: null });
  }

  protected share(event: Event): void {
    event.stopPropagation();
    this.hand.shareOut(!this.hand.isPicking());
  }

  /** Has what has been taken up turned on those of the other side as well, or no more. */
  protected turnOnAny(event: Event): void {
    event.stopPropagation();
    this.hand.turnOnAny(!this.hand.isAtAnybody());
  }

  protected doPicked(event: Event): void {
    event.stopPropagation();
    this.hand.turnOnPicked();
  }

  /** Has one ray or dart more go at somebody picked out, or one fewer. */
  protected shareAnew(who: string, by: 1 | -1, event: Event): void {
    event.stopPropagation();
    this.hand.shareAnew(who, by);
  }

  /** Heals the one pressed with a point more, or less, out of the store. */
  protected drawMore(by: number, event: Event): void {
    event.stopPropagation();
    const pool = this.pool();
    if (pool) this.drawFor(pool.amount + by, pool.cures);
  }

  /** Heals the one pressed with as many points as were typed, as far as the store goes. */
  protected drawTyped(event: Event): void {
    const input = event.target as HTMLInputElement;
    const pool = this.pool();
    const typed = Number.parseInt(input.value, 10);
    if (pool) this.drawFor(Number.isNaN(typed) ? pool.amount : typed, pool.cures);
    input.value = String(this.pool()?.amount ?? '');
  }

  /** Has the store end something the one pressed is under, or no longer. */
  protected toggleCure(name: Curable, event: Event): void {
    event.stopPropagation();
    const pool = this.pool();
    if (!pool) return;
    this.drawFor(
      pool.amount,
      pool.cures.map((cure) => (cure.name === name ? { ...cure, isOn: !cure.isOn } : cure))
    );
  }

  /** Chooses which weapon of the one pressed to carry off. */
  protected carryItem(item: string, event: Event): void {
    event.stopPropagation();
    this.hand.carry({ item });
  }

  /** Lifts whom what has been taken up carries off over where they are put, or no longer. */
  protected liftCarried(event: Event): void {
    event.stopPropagation();
    this.hand.carry({ lifted: !this.carry()?.lift?.isOn });
  }

  /** Carries off what of the one pressed as chosen. */
  protected doCarry(event: Event): void {
    event.stopPropagation();
    const pressed = this.pressed();
    if (pressed) this.hand.turnOn(pressed.who);
  }

  /** Has somebody the area put down catches on or off what has been taken up. */
  protected togglePick(who: string, event: Event): void {
    event.stopPropagation();
    const picks = this.picks();
    if (picks) this.hand.togglePick(picks.cell, who);
    else this.puts.togglePick(who);
  }

  /** Turns what has been taken up, put down, on those picked of whom its area catches. */
  protected doPicks(event: Event): void {
    event.stopPropagation();
    const picks = this.picks();
    if (picks) this.hand.turnOnCell(picks.cell);
  }

  /** Does what has been taken up the way chosen for it, where it is pointed at nothing. */
  protected doAsChosen(event: Event): void {
    event.stopPropagation();
    if (this.questions.isAsking()) this.questions.ask();
    else this.hand.doAsChosen();
  }

  /** Draws on the store for the one pressed as chosen. */
  protected doDraw(event: Event): void {
    event.stopPropagation();
    const pool = this.pool();
    if (pool) this.hand.turnOn(pool.who);
  }

  /** Casts what has been taken up with its wall as it is laid now. */
  protected layWall(event: Event): void {
    event.stopPropagation();
    this.walls.settle();
  }

  /** Casts what has been taken up at the places put for it. */
  protected castAtPlaces(event: Event): void {
    event.stopPropagation();
    this.puts.cast();
  }

  protected doHere(event: Event): void {
    event.stopPropagation();
    const at = this.here();
    if (at !== null) this.hand.turnOnCell(at);
  }

  protected awaitWhat(what: PoisedFor, event: Event): void {
    event.stopPropagation();
    this.hand.await(what);
  }

  protected getReady(event: Event): void {
    event.stopPropagation();
    this.hand.getReady();
  }

  protected putDown(event: Event): void {
    event.stopPropagation();
    this.hand.putDown();
  }

  protected castOnHit(event: Event): void {
    event.stopPropagation();
    this.hand.castOnHit();
  }

  protected letHitGo(event: Event): void {
    event.stopPropagation();
    this.hand.letHitGo();
  }

  protected moveCompelled(event: Event): void {
    event.stopPropagation();
    this.hand.moveCompelled();
  }

  protected end(event: Event): void {
    event.stopPropagation();
    this.hand.end();
  }

  protected goByItself(event: Event): void {
    event.stopPropagation();
    const piece = this.turn()?.current.piece;
    if (piece) this.adventure.setActsByItself(piece, true);
  }

  /** Puts away what was told of and whatever list was out; with no fight on, the one asked for is out to begin with. */
  protected putAway(): void {
    this.peeked.set(null);
    const led = this.turn()?.isAside && !this.armed() ? this.hand.led() : null;
    this.listing.set(this.lists().some(({ what }) => what === led) ? led : null);
  }

  protected leave(): void {
    this.peeked.set(null);
  }

  private drawFor(amount: number, cures: readonly CureChip[]): void {
    this.hand.draw({ amount, cures: cures.filter(({ isOn }) => isOn).map(({ name }) => name) });
  }

  private pieceOf(mark: string): GameCharacter | undefined {
    return this.turn()?.board.cast.find((one) => one.mark === mark)?.piece;
  }

  /** What is told of a walk to a cell: how far it goes, what it leaves, and whether it draws a blow. */
  private walkTip(spot: HandSpot, turn: HandTurn, cell: number): Omit<HandTip, 'isAsking'> {
    const feet = turn.reach.feetTo(cell);
    const up = turn.reach.upAt(cell);
    return {
      spot,
      title: this.say('walks', { cells: cellsOf(feet) }),
      lines: [
        this.say('stays', { cells: cellsOf(turn.feet - feet) }),
        ...(up === undefined || up === turn.heights?.now
          ? []
          : [this.say(up > 0 ? 'aloft.comesUp' : 'aloft.comesDown', { feet: up })]),
      ],
      isDaring: turn.reach.isDaring(cell),
    };
  }

  /** The name of a check, with the skill it is made with where there is one. */
  private checkOf({ ability, skill }: NonNullable<Prospect['check']>): string {
    const words = this.turn()?.board.words;
    if (!words) return '';
    const named = words.ability(ability);
    return skill ? this.say('checkWith', { ability: named, skill: words.skill(skill) }) : named;
  }

  private compassName(way: CompassWay): string {
    return this.t(`feature.dungeonRun.compass.${way}`);
  }

  /** Whom something is cast on of those it catches, as it is told: how many may be picked, and a chip for each. */
  private picksSaid({ by, most, ones, on, isReady, refused }: HandPicks) {
    const said =
      most === null
        ? this.say(by === 'spare' ? 'picks.spareAny' : 'picks.any')
        : this.say(by === 'spare' ? 'picks.spare' : 'picks.most', { most });
    const chips = ones.map(({ who, isFriend, isOn, isBeyond }) => {
      const name = this.nameOfPiece(who);
      const named = isFriend ? this.say('picks.friend', { name }) : name;
      return { who, isOn, said: isBeyond ? this.say('picks.beyond', { name: named }) : named };
    });
    return { said, chips, on, isChosen: by === 'choose', isReady, refused };
  }

  /** What somebody goes by, by their mark, or a thing to be struck, by its id (see `thingName`). */
  private nameOfPiece(mark: string): string {
    const piece = this.pieceOf(mark);
    const words = this.turn()?.board.words;
    if (piece || !words) return piece?.name ?? '';
    const say = (key: string, params: Record<string, unknown>): string => this.t(`${THING_WORDS}.${key}`, params);
    return thingName(mark, { words, nameOf: (id) => this.pieceOf(id)?.name ?? '', say }) ?? '';
  }

  /** What a use is likely to come to against somebody, for the face it has in the turn order. */
  private aimOf(prospect: Prospect): TurnAim {
    const { is, chance, amount, feet, isDaring } = prospect;
    const shorts = {
      hit: `${Math.round(chance * 100)}%`,
      fails: `${Math.round(chance * 100)}%`,
      sure: this.say('sureShort'),
      heals: `+${Math.round(amount)}`,
      frees: `${Math.round(chance * 100)}%`,
      helps: '',
    };
    const told = [this.oddsOf(prospect), ...this.coverOf(prospect)];
    if (feet > 0) told.push(this.say('walks', { cells: cellsOf(feet) }));
    if (isDaring) told.push(this.say('daring'));
    const isPicked = this.hand.picked().includes(prospect.who);
    return { short: shorts[is], told: told.filter((line) => line !== ''), isDaring, isPicked };
  }

  /** What cover somebody has against it from where it is done, where that has any. */
  private coverOf({ cover }: Prospect): string[] {
    return cover ? [this.say(cover === 5 ? 'coverMost' : 'coverHalf')] : [];
  }

  /** What a use is likely to come to against somebody, in a line. */
  private oddsOf({ who, is, chance, amount, times: whole, check }: Prospect): string {
    const times = this.hand.isPicking() ? (this.hand.shots()?.get(who) ?? 1) : whole;
    const average = this.say(times > 1 ? 'averageTimes' : 'average', { amount: Math.round(amount), times });
    const harm = amount > 0 ? [average] : [];
    const percent = Math.round(chance * 100);
    switch (is) {
      case 'hit':
      case 'fails':
        return [this.say(is, { percent }), ...harm].join('・');
      case 'sure':
        return [this.say('sure'), ...harm].join('・');
      case 'heals':
        return this.say(this.armed()?.pooled ? 'healsExactly' : 'heals', { amount: Math.round(amount) });
      case 'frees':
        return check ? this.say('frees', { check: this.checkOf(check), dc: check.dc, percent }) : '';
      case 'helps':
        return '';
    }
  }
}

function cellsOf(feet: number): number {
  return Math.floor(feet / FEET_A_CELL);
}
