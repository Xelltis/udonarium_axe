import { TestBed } from '@angular/core/testing';
import type { RunWish } from '@axe/application/adventure/adventure-begin.service';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { RUN_MUSIC_DECK } from '@axe/application/adventure/adventure-music.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { makeCreaturePiece } from '@axe/application/adventure/adventure-sheet';
import { AdventureTurnService } from '@axe/application/adventure/adventure-turn.service';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { DICE_ENGINE_LOADER } from '@axe/application/dice/dice-render.service';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { adventurersFrom } from '@axe/domain/adventure/adventurers-kept';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { type RulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import {
  changeRunOptions,
  DEFAULT_RUN_OPTIONS,
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
} from '@axe/domain/adventure/run-records';
import type { RunThing, TouchedKind } from '@axe/domain/adventure/run-things';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import { type AdventurerRole, choicesMadeBy } from '@axe/domain/rules5e/adventurers';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { INSPIRATION } from '@axe/domain/rules5e/inspiration';
import { inVariant } from '@axe/domain/rules5e/monster-variants';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { asRulesEdition } from '@axe/domain/rules5e/rules-data';
import { kegAt, type Snare } from '@axe/domain/rules5e/snares';
import { tieIdOf } from '@axe/domain/rules5e/struck-things';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

/** An adventure of the usual four down the first floor, the same floor every time. */
export const A_WISH: RunWish = {
  zone: 'cathedral',
  floor: 1,
  seed: 4,
  edition: '5.2.1',
  grade: 'moderate',
  options: DEFAULT_RUN_OPTIONS,
  heroes: (['fighter', 'cleric', 'rogue', 'wizard'] as const).map((role) => ({ role, level: 1 })),
  own: [],
};

const adventurers = new Map<RulesEdition, ReturnType<typeof adventurersFrom>>();

/** The adventurers of an edition, kept from one test to the next as the app keeps them from one look to the next. */
function adventurerBy(edition: RulesEdition): ReturnType<typeof adventurersFrom> {
  const known = adventurers.get(edition) ?? adventurersFrom(rulesShelf(edition).spells);
  adventurers.set(edition, known);
  return known;
}

/** The rules of an edition as the app has them once it has read them. */
export function shelfOf(edition: RulesEdition): RulesShelf {
  const { monsters, monster, spells, spellOf } = rulesShelf(edition);
  return {
    edition,
    monsters,
    creatureOf: (key, clothes) =>
      'monster' in key ? inVariant(monster(key.monster), key.variant, spells) : adventurerBy(edition)(key, clothes),
    choicesOf: ({ role, level, edition: of, seed, picks, pack }) =>
      choicesMadeBy(role, level, of, { spells, seed, picks, pack }),
    spells,
    spellOf,
  };
}

/** What a room goes on an adventure with under test: the rules off the disk, and no pictures drawn. */
export const ADVENTURE_PROVIDERS = [
  ...TEST_PROVIDERS,
  ...provideTranslocoTesting(),
  { provide: SCENE_IMAGE_EXPORTER, useValue: () => Promise.reject(new Error('nothing to draw on')) },
  { provide: DICE_ENGINE_LOADER, useValue: () => new Promise(() => undefined) },
  { provide: RUN_MUSIC_DECK, useValue: { play: () => undefined, retry: () => false, dispose: () => undefined } },
  {
    provide: BundledModelIntakeService,
    useValue: {
      identifiersOf: () => Promise.resolve(new Map()),
      identifierOf: (name: string) => Promise.resolve(`held ${name}`),
    },
  },
  {
    provide: RulesLibraryService,
    useValue: {
      shelf: (edition: RulesEdition) => Promise.resolve(shelfOf(edition)),
      words: (edition: RulesEdition) =>
        Promise.resolve(new RulesWords(TestBed.inject(TRANSLATE_FN), rulesNames(), shelfOf(edition).spellOf, edition)),
    },
  },
];

/** The pieces of some marks, in the order of the marks. */
export function piecesOf(marks: readonly string[]): GameCharacter[] {
  const named = piecesByKey(ObjectStore.instance.getObjects<GameCharacter>(GameCharacter));
  return marks.map((mark) => named.get(mark)!);
}

/** The party of an adventure. */
export function heroesIn(run: DungeonRun): GameCharacter[] {
  return piecesOf(readMarks(run.heroes));
}

/** The foes of an adventure, band by band. */
export function foesIn(run: DungeonRun): GameCharacter[][] {
  return readRunBands(run.bands).map(({ pieces }) => piecesOf(pieces));
}

/**
 * Has one of a little floor’s party be an animal that goes with it instead, before the board is made ready: a riding
 * horse unless it is to be another.
 */
export function asAnimal({ run, piece }: LittleFloor, letter: string, monster = 'riding-horse', size = 2): string {
  const animal = piece(letter);
  const mark = animal.sceneKey;
  animal.rulesKey = writeRulesKey({ edition: '5.2.1', monster });
  animal.size = size;
  rulesFieldOf(animal, 'speed')!.value = shelfOf('5.2.1').creatureOf({ edition: '5.2.1', monster })!.speed.walk / 5;
  run.heroes = JSON.stringify(readMarks(run.heroes).filter((one) => one !== mark));
  run.allies = JSON.stringify([...readMarks(run.allies), mark]);
  return mark;
}

/** What stands on a little floor for somebody to put a hand to, by the letters they are set out as. */
const THINGS: Readonly<Record<string, TouchedKind>> = {
  $: 'treasureChest',
  '%': 'barrel',
  '~': 'holyFountain',
  '&': 'shrine',
  '!': 'lever',
};

/** The cells some rows of text have a letter on. */
function cellsOf(rows: readonly string[], letter: string): number[] {
  return [...rows.join('')].flatMap((one, at) => (one === letter ? [at] : []));
}

/** A little floor of a few rows of text, for a test to say what stands where. */
export interface LittleFloor {
  run: DungeonRun;
  table: GameTable;
  /** The pieces by the letters they were set out as. */
  piece: (letter: string) => GameCharacter;
  doors: Terrain[];
  /** The column and the row a piece stands on. */
  standing: (piece: GameCharacter) => [number, number];
}

/**
 * Lays out a floor from rows of text: `#` is a wall, `+` a shut door, `$` a chest and `%` a barrel, both with something
 * in them, `~` a spring, `&` a shrine, `*` a keg of powder, `=` a door locked by the lever `!`, a small letter one of
 * the party, and a capital one a foe, each foe a band of its own, awake. The party are fighters of the first level and
 * the foes of the kind given, or each of the kind given for its letter.
 */
export function littleFloor(
  rows: readonly string[],
  foe: string | Readonly<Record<string, string>> = 'goblin-warrior'
): LittleFloor {
  const table = new GameTable();
  table.width = rows[0].length;
  table.height = rows.length;
  table.gridSize = 50;
  table.initialize();
  const doors: Terrain[] = [];
  const things: RunThing[] = [];
  const kegs: Snare[] = [];
  const pieces = new Map<string, GameCharacter>();
  rows.forEach((row, down) =>
    [...row].forEach((letter, across) => {
      const at = { name: 'table', x: across * 50, y: down * 50 };
      if ('#+='.includes(letter)) {
        const block = Terrain.create('壁', 1, 1, 2, '', '');
        block.location = at;
        table.appendChild(block);
        if (letter !== '#') {
          block.setDoor(DoorStyle.SWING, false);
          doors.push(block);
        }
        if (letter === '=') {
          block.isDoorLocked = true;
          block.name = TestBed.inject(TRANSLATE_FN)('feature.tabletop.dungeonGenerator.piece.doorLocked');
        }
      } else if (letter in THINGS) {
        const block = Terrain.create('物', 1, 1, 1, '', '');
        block.location = at;
        table.appendChild(block);
        const kind = THINGS[letter];
        const opens = kind === 'lever' ? { opens: cellsOf(rows, '=') } : {};
        things.push({ id: `t${things.length}`, kind, x: across, y: down, w: 1, h: 1, done: false, ...opens });
      } else if (letter === '*') {
        const block = Terrain.create('樽', 1, 1, 0.89, '', '');
        block.location = at;
        block.blocksSight = false;
        block.modelIdentifier = 'held prop_powderKeg';
        table.appendChild(block);
        kegs.push(kegAt(`k${kegs.length}`, down * row.length + across, 0));
      } else if (/[a-z]/i.test(letter)) {
        const isFoe = letter === letter.toUpperCase();
        const key: RulesKey = isFoe
          ? { edition: '5.2.1', monster: typeof foe === 'string' ? foe : (foe[letter] ?? 'goblin-warrior') }
          : { edition: '5.2.1', role: 'fighter', level: 1 };
        const t = TestBed.inject(TRANSLATE_FN);
        const shelf = shelfOf('5.2.1');
        const words = new RulesWords(t, rulesNames(), shelf.spellOf);
        const piece = makeCreaturePiece(shelf.creatureOf(key)!, { key, name: letter, imageIdentifier: '', t, words });
        piece.location = at;
        pieces.set(letter, piece);
      }
    })
  );
  const marks = markForScenes([...pieces.values()], [...pieces.values()]);
  const marked = [...pieces.keys()].map((letter, index) => ({ letter, mark: marks[index] }));
  const run = new DungeonRun();
  run.tableIdentifier = table.identifier;
  run.edition = '5.2.1';
  run.heroes = JSON.stringify(marked.filter(({ letter }) => letter === letter.toLowerCase()).map(({ mark }) => mark));
  run.bands = JSON.stringify(
    marked
      .filter(({ letter }) => letter === letter.toUpperCase())
      .map(({ letter, mark }) => ({ id: letter, room: 0, mood: 'guard', pieces: [mark] }))
  );
  run.things = things.length > 0 ? JSON.stringify(things) : '';
  run.snares = kegs.length > 0 ? JSON.stringify(kegs) : '';
  run.initialize();
  spendAllInspiration(run);
  TableSelecter.instance.viewTableIdentifier = table.identifier;
  return {
    run,
    table,
    doors,
    piece: (letter) => pieces.get(letter)!,
    standing: ({ location }) => [location.x / 50, location.y / 50],
  };
}

/**
 * Sets a floor out as {@link littleFloor} does, with a fight begun on it against the first of its bands
 * and the turn of one of them come. The seat under test runs the adventure, so it must have its cursor
 * made and lead the game; every die comes up the same, and nothing waits to be seen. With the kinds of the foes given by
 * their letters, they are all of one band, and a hand plays the turn come.
 */
export async function floorInFight(
  rows: readonly string[],
  goes = 'a',
  {
    role = 'fighter',
    level = 1,
    seed,
    foes,
  }: { role?: AdventurerRole; level?: number; seed?: string; foes?: Readonly<Record<string, string>> } = {}
): Promise<LittleFloor> {
  markProtocols(PeerCursor.myCursor);
  const fights = TestBed.inject(AdventureFightService);
  fights.draw = () => 0.3;
  const floor = littleFloor(rows, foes);
  if (foes) floor.piece(goes).autoPlay = '0';
  floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role, level, ...(seed === undefined ? {} : { seed }) });
  floor.run.options = changeRunOptions('', { pace: 'instant' });
  TestBed.inject(AdventureSeatService).claim(floor.run);
  TestBed.tick();
  await TestBed.inject(AdventureBoardService).prepare(floor.run);
  const [band, ...others] = readRunBands(floor.run.bands);
  if (foes) {
    const pieces = [band, ...others].flatMap((one) => one.pieces);
    floor.run.bands = JSON.stringify([{ ...band, pieces }]);
  }
  await fightOn(floor, [band.id], goes);
  return floor;
}

/**
 * Begins a fight against some bands of a floor whose rules have been read, with the turn of one of its pieces come. None
 * of the party has any inspiration left, for nobody to be asked about the dice they roll.
 */
export async function fightOn({ run, piece }: LittleFloor, bands: readonly string[], goes: string): Promise<void> {
  spendAllInspiration(run);
  const summary = DataSummarySetting.instance;
  summary.sortTag = TestBed.inject(TRANSLATE_FN)('feature.dungeonRun.sheet.order');
  summary.sortOrder = SortOrder.DESC;
  const fights = TestBed.inject(AdventureFightService);
  fights.begin(run, bands);
  for (const one of ObjectStore.instance.getObjects(GameCharacter)) rulesFieldOf(one, 'order')!.value = 5;
  rulesFieldOf(piece(goes), 'order')!.value = 20;
  fights.startRounds();
  await TestBed.inject(AdventureTurnService).play(run);
  await new Promise<void>((done) => queueMicrotask(done));
}

/** Has one of the party use up the inspiration it sets out with, for nobody to be asked about its rolls. */
export function spendInspiration({ run, piece }: LittleFloor, letter = 'a'): void {
  writeInspiration(run, piece(letter).sceneKey, { [inspirationOf(run)]: 1 });
}

/** Has all of a party use up the inspiration they set out with (see {@link spendInspiration}). */
export function spendAllInspiration(run: DungeonRun): void {
  readMarks(run.heroes).forEach((mark) => writeInspiration(run, mark, { [inspirationOf(run)]: 1 }));
}

/** Gives one of the party back the inspiration it sets out with, for it to be asked about its rolls again. */
export function regainInspiration({ run, piece }: LittleFloor, letter = 'a'): void {
  writeInspiration(run, piece(letter).sceneKey, {});
}

/** Has one of a party add what it may once a turn each time in a fight without being asked, by the name of that. */
export function sayAlways({ run, piece }: LittleFloor, name: string, letter = 'a'): void {
  const { sceneKey } = piece(letter);
  const kept = readFightersKept(run.fighters);
  const words = { ...kept[sceneKey]?.words, [name]: 'always' as const };
  run.fighters = JSON.stringify({ ...kept, [sceneKey]: { ...kept[sceneKey], words } });
}

function inspirationOf({ edition }: DungeonRun): string {
  return INSPIRATION[asRulesEdition(edition)];
}

function writeInspiration(run: DungeonRun, mark: string, spent: Readonly<Record<string, number>>): void {
  const kept = readFightersKept(run.fighters);
  const { [inspirationOf(run)]: _, ...used } = kept[mark]?.used ?? {};
  run.fighters = JSON.stringify({ ...kept, [mark]: { ...kept[mark], used: { ...used, ...spent } } });
}

/**
 * Has one of the pieces on a floor held in the webs of another as the last thing done in its fight, and answers what
 * those go by as something to strike at.
 */
export function webUp({ run, piece }: LittleFloor, letter: string, by: string): string {
  const [who, from] = [letter, by].map((one) => piece(one).sceneKey);
  const web: EffectOn = {
    name: 'Web',
    from,
    condition: 'restrained',
    until: 'cured',
    thing: { ac: 10, hp: 5, vulnerable: ['fire'], immune: ['poison', 'psychic'] },
  };
  const kept = readFightersKept(run.fighters);
  run.fighters = JSON.stringify({ ...kept, [who]: { ...kept[who], effects: [web] } });
  const fight = readRunFight(run.fight)!;
  run.fight = JSON.stringify({ ...fight, nth: fight.nth + 1 });
  return tieIdOf(who, web);
}

/** A character with a sheet that has never heard of these rules, at home on the table of the room. */
export function guestOf(name: string, hp = 20): GameCharacter {
  const piece = GameCharacter.create(name, 1, '');
  for (const child of [...piece.detailDataElement!.children]) child.destroy();
  const group = DataElement.create('基本', '', { role: 'group' });
  group.appendChild(DataElement.create('HP', hp, { type: 'numberResource', currentValue: `${hp - 3}` }));
  group.appendChild(DataElement.create('AC', 16, {}));
  group.appendChild(DataElement.create('イニシアチブ', '+4', {}));
  const section = DataElement.create('能力', '', { role: 'section' });
  section.appendChild(group);
  piece.detailDataElement!.appendChild(section);
  piece.chatPalette!.setPalette('1d20+5 長剣\n1d8+3 長剣');
  piece.location = { name: 'table', x: 350, y: 100 };
  piece.posZ = 25;
  return piece;
}
