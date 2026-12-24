import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import {
  AtHandService,
  type BreakingAtHand,
  type FoeFace,
  type KegAtHand,
  type LockAtHand,
  type SnareAtHand,
  type ThingAtHand,
  type UnawareBand,
} from '@axe/application/adventure/at-hand.service';
import { SensedService } from '@axe/application/adventure/sensed.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import { askGoingOn } from '@axe/domain/adventure/run-asks';
import { isOpenable, isWonder, type TouchedKind } from '@axe/domain/adventure/run-things';
import { dayOf, HOUR_S } from '@axe/domain/adventure/run-time';
import { AfreshBandComponent } from '@axe/features/dungeon-run/afresh-band/afresh-band.component';
import { CarryWayService } from '@axe/features/dungeon-run/carry-way.service';
import {
  DeedPeekComponent,
  type PeekPlace,
  peekPlaceFor,
} from '@axe/features/dungeon-run/deed-tile/deed-peek.component';
import { deedPicture, exploringPicture } from '@axe/features/dungeon-run/deed-tile/deed-picture';
import { DeedTileComponent } from '@axe/features/dungeon-run/deed-tile/deed-tile.component';
import { DoorMarksComponent } from '@axe/features/dungeon-run/door-marks/door-marks.component';
import { SensedMarksComponent } from '@axe/features/dungeon-run/sensed-marks/sensed-marks.component';
import { StandingMarksComponent } from '@axe/features/dungeon-run/standing-marks/standing-marks.component';
import { ThingPressService } from '@axe/features/dungeon-run/thing-press.service';
import { WayTipComponent } from '@axe/features/dungeon-run/way-tip/way-tip.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { FacePictureDirective } from '@axe/ui/directives/face-picture.directive';
import { FadedEndsDirective } from '@axe/ui/directives/faded-ends.directive';
import { FootBandDirective } from '@axe/ui/directives/foot-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoService } from '@jsverse/transloco';

/** Something there is to do where the party stands, as it is drawn. */
interface ExploreTile {
  readonly key: string;
  readonly picture: string;
  readonly name: string;
  /** The face of one of the foes it is done to, and who they all are; none and nothing for what is done to a thing. */
  readonly face?: FoeFace;
  readonly whom?: string;
  /** What it takes, under the name. */
  readonly note?: string;
  /** Whom it would be the worse for that it is not meant for, as a warning under the name. */
  readonly warning?: string;
  /** How many of them there are to do it to, one after another. */
  readonly count?: number;
  /** What is told of it as it is pointed at. */
  readonly lines: readonly string[];
  /** What it is called by whoever hears the screen read. */
  readonly label: string;
  readonly act: () => void;
}

/**
 * The band at the foot of the table for what the party may do where they stand while no fight is on, as pictures
 * with nothing behind them, like those a turn is played from: to strike foes who have not noticed them, to light
 * the kegs of powder foes stand by, to see to the traps they know of, pick the locks they stand by and break what
 * shuts them out, to open what is beside them, to go down the stairs they have come to, to go to the shop, to cast and
 * use what they know and what they carry, which is laid out as in a turn of a fight (see `TurnHandBandComponent`), to
 * choose anew what may be after a rest (see `AfreshBandComponent`), and to rest. It stands where the band of a turn
 * does, and goes as a fight begins. The doors they stand by are marked to be opened where they are drawn
 * (`DoorMarksComponent`).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'explore-band',
  templateUrl: './explore-band.component.html',
  host: { class: 'contents' },
  imports: [
    AfreshBandComponent,
    FootBandDirective,
    DeedPeekComponent,
    DeedTileComponent,
    DoorMarksComponent,
    SensedMarksComponent,
    StandingMarksComponent,
    FacePictureDirective,
    FadedEndsDirective,
    TableToolDirective,
    SafePipe,
    WayTipComponent,
  ],
  providers: [AtHandService, CarryWayService, ThingPressService],
})
export class ExploreBandComponent {
  protected readonly atHand = inject(AtHandService);
  /** What putting down one of the party carried would come to, told beside the pointer. */
  protected readonly carryTip = inject(CarryWayService).tip;
  private readonly adventure = inject(AdventureRunService);
  private readonly dock = inject(PanelDockService);
  private readonly panels = inject(RoomPanelService);
  private readonly senses = inject(SensedService);
  private readonly shop = inject(AdventureShopService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  protected readonly zIndex = Z_TABLE_BANDS;

  protected readonly label = computed(() => this.say('explore.label'));
  /** That the foes in sight have not noticed the party, while there are any to strike first. */
  protected readonly unaware = computed(() => (this.atHand.strike() ? this.say('firstStrike.unaware') : ''));

  /**
   * What the spells of the characters this seat plays tell of what is about them without telling where it is: that
   * there is any of what they look for, or which way the nearest of it is.
   */
  protected readonly findings = computed<readonly { readonly key: string; readonly says: string }[]>(() =>
    this.senses.found().flatMap(({ key, finding, what = '', moving }) => {
      if (!('of' in finding)) return finding.cells ? [] : [{ key, says: this.say(`found.${finding.sort}`) }];
      if (finding.feet === undefined) return [{ key, says: this.say('found.none', { what }) }];
      const where = finding.way
        ? this.say('found.way', { what, way: this.say(`compass.${finding.way}`) })
        : this.say('found.here', { what });
      return [{ key, says: moving ? this.say('found.moving', { where, way: this.say(`compass.${moving}`) }) : where }];
    })
  );

  /** Whether somebody of the party is asked something, which nothing else is done before the answer to. */
  private readonly isAsked = computed(() => {
    const run = this.adventure.run();
    return run !== null && askGoingOn(run) !== null;
  });

  /** What there is to do, as it is drawn: the kinds of it apart from one another, none of them empty. */
  protected readonly groups = computed<readonly (readonly ExploreTile[])[]>(() =>
    this.isAsked() || this.atHand.isCasting() || this.atHand.choosing()
      ? []
      : [
          this.strikes(),
          this.kegs(),
          [...this.snares(), ...this.locks(), ...this.breakings()],
          this.things(),
          [...this.stairs(), ...this.shops()],
          [...this.casts(), ...this.usings(), ...this.preparations()],
          this.rests(),
        ].filter(({ length }) => length > 0)
  );

  private readonly peeked = signal<{ readonly key: string; readonly place: PeekPlace } | null>(null);
  /** The tile pointed at, with where to tell of it, or null once there is no such tile any more. */
  protected readonly peek = computed(() => {
    const peeked = this.peeked();
    const tile = this.groups()
      .flat()
      .find(({ key }) => key === peeked?.key);
    return peeked && tile ? { place: peeked.place, name: tile.name, lines: tile.lines } : null;
  });

  constructor() {
    inject(ThingPressService);
  }

  /** Goes to the shop, in the panel of the adventure. */
  protected goShopping(): void {
    this.shop.enter();
    this.panels.show('dungeonRun');
  }

  protected press({ act }: ExploreTile, event: Event): void {
    event.stopPropagation();
    this.leave();
    act();
  }

  /** Tells of what a pointer has come over, or the keys have come to. */
  protected tellOf({ key }: ExploreTile, event: PointerEvent | FocusEvent): void {
    const place = peekPlaceFor(event, this.dock.tableRange());
    if (place) this.peeked.set({ key, place });
  }

  protected leave(): void {
    this.peeked.set(null);
  }

  private strikes(): ExploreTile[] {
    const strike = this.atHand.strike();
    if (!strike) return [];
    const { does } = strike;
    const tells = does ? [this.say('firstStrike.note'), does] : [this.say('firstStrike.begin')];
    return strike.bands.map((band: UnawareBand): ExploreTile => ({
      key: `first-strike-${band.id}`,
      picture: exploringPicture('ambush'),
      name: this.say(does ? 'firstStrike.ambush' : 'firstStrike.strike'),
      face: band.face,
      whom: band.names,
      lines: [band.names, ...tells],
      label: [this.say('firstStrike.strikeOne', { names: band.names }), ...tells].join(' '),
      act: () => this.atHand.at(band),
    }));
  }

  /** The kegs of powder to light, one for each blast, as kegs that set one another off all go up together. */
  private kegs(): ExploreTile[] {
    const kegs = this.atHand.kegs();
    return kegs
      .filter(({ blast }, at) => kegs.findIndex((one) => one.blast === blast) === at)
      .map((one: KegAtHand): ExploreTile => {
        const warning = one.friends ? this.say('keg.friends', { names: one.friends }) : '';
        const lights = this.say('keg.lightOn', { names: one.foes });
        return {
          key: `light-${one.keg.id}`,
          picture: deedPicture('light-keg'),
          name: this.say('rules.house.light-keg'),
          face: one.face,
          whom: one.foes,
          warning,
          lines: told(one.foes, this.say('hand.about.light-keg'), this.by(one.byName), warning),
          label: told(lights, warning).join(' '),
          act: () => this.atHand.light(one),
        };
      });
  }

  /** The ways to see to the traps at hand, each of the first trap of its kind, as one is seen to after another. */
  private snares(): ExploreTile[] {
    const near = this.atHand.snares().filter(({ by }) => by !== null);
    const isLike = (a: SnareAtHand, b: SnareAtHand): boolean => a.snare.kind === b.snare.kind && a.stop === b.stop;
    return near
      .filter((one, at) => near.findIndex((other) => isLike(one, other)) === at)
      .map((one: SnareAtHand): ExploreTile => {
        const { kind } = one.snare;
        const name = this.say(`snare.stop.${one.stop}`);
        const what = this.say(`rules.snare.${kind}`);
        const note = one.dc === null ? '' : this.say('snare.roll', { dc: one.dc });
        return {
          key: `disarm-${kind}-${one.stop}`,
          picture: exploringPicture('disarm', kind),
          name,
          note,
          whom: what,
          lines: told(what, note, this.by(one.byName)),
          label: told(name, what, note).join(' '),
          act: () => this.atHand.seeTo(one),
        };
      });
  }

  /** The lock to pick, the first of them where there are several to hand. */
  private locks(): ExploreTile[] {
    return this.atHand
      .locks()
      .slice(0, 1)
      .map((one: LockAtHand): ExploreTile => {
        const name = this.say('lock.pick');
        const note = this.say('snare.roll', { dc: one.dc });
        return {
          key: 'pick-lock',
          picture: exploringPicture('disarm', 'needle'),
          name,
          note,
          lines: told(note, this.by(one.byName)),
          label: told(name, note).join(' '),
          act: () => this.atHand.pickLock(one),
        };
      });
  }

  /** What there is to break, each way of it for each sort of thing at hand. */
  private breakings(): ExploreTile[] {
    return this.atHand.breakings().map((one: BreakingAtHand): ExploreTile => {
      const { how, what, dc, rounds } = one;
      const name = this.say(`fixture.${how}`);
      const whom = this.say(`tale.fixture.${what}`);
      const note =
        dc !== undefined
          ? this.say('snare.roll', { dc })
          : rounds !== undefined
            ? this.say('fixture.rounds', { count: rounds })
            : '';
      return {
        key: `${how}-${what}`,
        picture: exploringPicture(how),
        name,
        note,
        whom,
        lines: told(whom, note, this.by(one.byName)),
        label: told(name, whom, note).join(' '),
        act: () => this.atHand.breakUp(one),
      };
    });
  }

  /** What there is to open, to drink of, to pray at or to pull, those of one kind together, as beside several chests it does not matter which is first. */
  private things(): ExploreTile[] {
    const kinds = new Map<TouchedKind, ThingAtHand[]>();
    for (const one of this.atHand.inReach()) kinds.set(one.thing.kind, [...(kinds.get(one.thing.kind) ?? []), one]);
    return [...kinds].map(([kind, [first, ...rest]]): ExploreTile => {
      const name = this.say(`open.${kind}`);
      const count = rest.length + 1;
      const about = isOpenable(first.thing) ? [] : [this.say(`open.about.${kind}`)];
      if (isWonder(first.thing)) about.push(this.say('open.once'));
      return {
        key: `open-${kind}`,
        picture: exploringPicture('open', kind),
        name,
        count,
        lines: [...about, this.by(first.byName)],
        label: [count > 1 ? `${name} ${this.say('pouch.count', { count })}` : name, ...about].join(' '),
        act: () => void this.atHand.openThing(first),
      };
    });
  }

  private stairs(): ExploreTile[] {
    const floor = this.atHand.below();
    if (floor === null) return [];
    const zone = this.say(`zone.${zoneOfFloor(floor).id}`);
    const place = this.say('floorName', { zone, floor });
    return [
      {
        key: 'go-down',
        picture: exploringPicture('descend'),
        name: this.say('stairs.go'),
        note: place,
        lines: [this.say('stairs.down', { place }), this.say('stairs.all')],
        label: this.say('stairs.down', { place }),
        act: () => this.atHand.goDown(),
      },
    ];
  }

  /** The way to the shop, where it is open to this seat. */
  private shops(): ExploreTile[] {
    if (!this.atHand.mayGoShopping()) return [];
    const name = this.say('shop.open');
    const about = this.say('shop.openNote');
    return [
      {
        key: 'go-shopping',
        picture: exploringPicture('shop'),
        name,
        lines: [about],
        label: `${name} ${about}`,
        act: () => this.goShopping(),
      },
    ];
  }

  /** The spells and the features of their own of those this seat plays, laid out for the first of them. */
  private casts(): ExploreTile[] {
    const [first] = this.atHand.casters();
    if (!first) return [];
    const name = this.say('explore.cast.name');
    const about = this.say('explore.cast.about');
    return [
      {
        key: 'explore-cast',
        picture: deedPicture('spells'),
        name,
        lines: [about],
        label: `${name} ${about}`,
        act: () => this.atHand.callFor(first),
      },
    ];
  }

  /** What those this seat plays may use of what the party carries, laid out for the first of them. */
  private usings(): ExploreTile[] {
    const [first] = this.atHand.itemUsers();
    if (!first) return [];
    const name = this.say('explore.items.name');
    const about = this.say('explore.items.about');
    return [
      {
        key: 'explore-items',
        picture: deedPicture('items'),
        name,
        lines: [about],
        label: `${name} ${about}`,
        act: () => this.atHand.callFor(first, 'items'),
      },
    ];
  }

  /**
   * What those this seat plays may choose anew, or see to about their books, laid out for the first of them with
   * something to choose of a level it gained, or else for the first.
   */
  private preparations(): ExploreTile[] {
    const all = this.atHand.preparers();
    const first = all.find(({ hasGrown }) => hasGrown) ?? all[0];
    if (!first) return [];
    const name = this.say(first.hasGrown ? 'explore.afresh.grown' : 'explore.afresh.name');
    const about = this.say(first.hasGrown ? 'explore.afresh.grownAbout' : 'explore.afresh.about');
    return [
      {
        key: 'explore-afresh',
        picture: deedPicture('scroll'),
        name,
        lines: [about],
        label: `${name} ${about}`,
        act: () => this.atHand.prepare(first.id),
      },
    ];
  }

  /**
   * The rests the party may take, for the seat that leads it, while nothing keeps it from resting: a long one
   * that may not be had yet is waited for first, and what may come upon the party at it is told.
   */
  private rests(): ExploreTile[] {
    const resting = this.atHand.restsHere();
    if (!resting) return [];
    const { wait, left, goesOn, from, wandering, shelter, edition } = resting;
    const isEarlier = edition === '5.1';
    const short = this.say('status.shortRest');
    const shortHow = this.say('rest.shortHow');
    const long = this.say('status.longRest');
    const hours = Math.ceil(left / HOUR_S);
    const waitNote = wait > 0 ? this.say('rest.waitFor', { hours: Math.ceil(wait / HOUR_S) }) : '';
    const note = goesOn ? this.say('rest.goesOnFor', { hours }) : waitNote;
    const waits =
      wait > 0
        ? [this.say(isEarlier ? 'rest.untilEarlier' : 'rest.until', { from: this.say('clock', dayOf(from)) })]
        : [];
    const lines = told(
      this.say(isEarlier ? 'rest.longHowEarlier' : 'rest.longHow'),
      ...waits,
      goesOn ? this.say('rest.goesOn', { hours }) : '',
      shelter?.as === 'dwelling'
        ? ''
        : wandering > 0
          ? this.say('rest.wanderers', { count: wandering })
          : this.say('rest.safe'),
      shelter ? this.say(`rest.in.${shelter.as}`, { spell: shelter.spell }) : ''
    );
    return [
      {
        key: 'rest-short',
        picture: exploringPicture('rest', 'short'),
        name: short,
        lines: [shortHow],
        label: `${short} ${shortHow}`,
        act: () => this.atHand.rest('shortRest'),
      },
      {
        key: 'rest-long',
        picture: exploringPicture('rest', 'long'),
        name: long,
        note,
        lines,
        label: told(long, note, ...lines).join(' '),
        act: () => this.atHand.rest('longRest'),
      },
    ];
  }

  private by(name: string): string {
    return this.say('explore.by', { name });
  }

  private say(key: string, params: Record<string, unknown> = {}): string {
    return this.transloco.translate(`feature.dungeonRun.${key}`, params, this.language());
  }
}

/** The lines there are something in. */
function told(...lines: readonly string[]): string[] {
  return lines.filter((line) => line !== '');
}
