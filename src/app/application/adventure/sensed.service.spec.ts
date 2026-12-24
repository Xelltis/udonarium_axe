import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { SensedService } from '@axe/application/adventure/sensed.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import type { BoonGiven } from '@axe/domain/rules5e/rules-data';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const DIVINE_SENSE: BoonGiven = { knows: { kinds: ['celestial', 'fiend', 'undead'], feet: 60, through: true } };

describe('SensedService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let hidden: Set<GameCharacter>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    hidden = new Set();
    vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation((piece) => !hidden.has(piece));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** A floor with those told of on it, `G` a monster out of this seat's sight, and `boon` on `a`. */
  function floorWith(rows: readonly string[], monster: string, boon?: BoonGiven): void {
    floor = littleFloor(rows, monster);
    if (boon) {
      const who = floor.piece('a').sceneKey;
      const effect: EffectOn = { name: 'Sense', from: who, turns: 100, boon };
      floor.run.fighters = JSON.stringify({ [who]: { effects: [effect] } });
    }
    hidden.add(floor.piece('G'));
  }

  async function sensed(): Promise<[string, string | undefined][]> {
    const service = TestBed.inject(SensedService);
    TestBed.tick();
    await vi.waitFor(() => expect(TestBed.inject(AdventureBoardService).wordsOf(floor.run)).not.toBeNull());
    await new Promise((done) => setTimeout(done));
    TestBed.tick();
    return service.sensed().map(({ piece, type }) => [piece.name, type]);
  }

  it('knows where the undead behind a wall is and of what sort it is', async () => {
    floorWith(['a.#.G'], 'zombie', DIVINE_SENSE);
    expect(await sensed()).toEqual([['G', 'undead']]);
  });

  it('knows which way one looked for is, by its name, and which way it moves once it has', async () => {
    floorWith(['a....', '.....', '..G..'], 'zombie');
    const [who, sought] = ['a', 'G'].map((letter) => floor.piece(letter).sceneKey);
    const boon: BoonGiven = { finds: [{ way: { one: sought }, feet: 1000 }] };
    const effect: EffectOn = { name: 'locate-creature', from: who, turns: 100, boon };
    floor.run.fighters = JSON.stringify({ [who]: { effects: [effect] } });
    await sensed();
    const found = () => TestBed.inject(SensedService).found();
    const told = () => found().map(({ what, finding, moving }) => [what, 'of' in finding && finding.way, moving]);
    expect(told()).toEqual([['G', 'southEast', undefined]]);
    const tellsOf = async (x: number, y: number, ...way: string[]) => {
      floor.piece('G').location = { name: 'table', x: x * 50, y: y * 50 };
      await vi.waitFor(() => expect(told()).toEqual([['G', ...way]]));
    };
    await tellsOf(4, 2, 'southEast', 'east');
    await tellsOf(4, 0, 'east', 'north');
  });

  it('tells what kind of venomous creature or sickness is found, and whose a weapon looked for is', async () => {
    floorWith(['a.G'], 'giant-spider');
    const [who, sought] = ['a', 'G'].map((letter) => floor.piece(letter).sceneKey);
    const boon: BoonGiven = {
      finds: [
        { sort: 'poison', feet: 30 },
        { way: { arm: 'shortbow', of: sought }, feet: 1000 },
      ],
    };
    const effect: EffectOn = { name: 'detect-poison-and-disease', from: who, turns: 100, boon };
    floor.run.fighters = JSON.stringify({ [who]: { effects: [effect] }, [sought]: { carries: 'sewer-plague' } });
    await sensed();
    const found = TestBed.inject(SensedService).found();
    const words = TestBed.inject(AdventureBoardService).wordsOf(floor.run)!;
    expect(found.map(({ what }) => what)).toEqual([
      words.listed([words.sought({ kind: 'giant-spider' }), words.doing('Sewer Plague')]),
      words.sought({ arm: 'shortbow', of: sought }, 'G'),
    ]);
  });

  it('knows nothing of a creature of another kind', async () => {
    floorWith(['a.#.G'], 'goblin-warrior', DIVINE_SENSE);
    expect(await sensed()).toEqual([]);
  });

  it('marks none this seat is shown', async () => {
    floorWith(['a.#.G'], 'zombie', DIVINE_SENSE);
    hidden.clear();
    expect(await sensed()).toEqual([]);
  });

  it.each([
    { feet: 20, felt: [['G', undefined]] },
    { feet: 15, felt: [] },
  ])('feels one 20 feet off without telling of what sort it is by a sense of $feet feet', async ({ feet, felt }) => {
    floorWith(['a...G'], 'zombie', { senses: { tremorsense: feet } });
    expect(await sensed()).toEqual(felt);
  });

  it('sees no farther than it feels, though the eyes of the rules reach there', async () => {
    floorWith(['a....G'], 'goblin-warrior', { ...DIVINE_SENSE, senses: { tremorsense: 10 } });
    expect(await sensed()).toEqual([]);
  });

  it('senses nothing while it is down', async () => {
    floorWith(['a.#.G'], 'zombie', DIVINE_SENSE);
    const who = floor.piece('a').sceneKey;
    const kept = JSON.parse(floor.run.fighters);
    floor.run.fighters = JSON.stringify({ [who]: { ...kept[who], state: 'dying' } });
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 0;
    expect(await sensed()).toEqual([]);
  });

  it('feels one through the ground however well that hides', async () => {
    floorWith(['a...G'], 'zombie', { senses: { tremorsense: 20 } });
    const who = floor.piece('G').sceneKey;
    floor.run.fighters = JSON.stringify({ ...JSON.parse(floor.run.fighters), [who]: { hidden: 30 } });
    expect(await sensed()).toEqual([['G', undefined]]);
  });

  it('feels nothing of one up in the air, though the eyes of the rules reach there', async () => {
    floorWith(['a..G'], 'goblin-warrior', { senses: { tremorsense: 20 } });
    const who = floor.piece('G').sceneKey;
    floor.run.fighters = JSON.stringify({ ...JSON.parse(floor.run.fighters), [who]: { up: 10 } });
    expect(await sensed()).toEqual([]);
  });

  it('tells a seat only of what the characters it plays sense', async () => {
    floorWith(['a.b.G'], 'zombie', DIVINE_SENSE);
    const isOf = vi.spyOn(TestBed.inject(AdventureRunService), 'mayPlay');
    isOf.mockImplementation((piece) => piece.name === 'b');
    expect(await sensed()).toEqual([]);
  });

  it('does not tell of what sort one is whose place alone is known', async () => {
    floorWith(['a.G'], 'zombie', { knows: { feet: 10, through: true, heard: true } });
    expect(await sensed()).toEqual([['G', undefined]]);
  });

  it('reads no board where nobody it plays senses anything out of sight', async () => {
    floorWith(['a...G'], 'zombie');
    const read = vi.spyOn(TestBed.inject(AdventureBoardService), 'read');
    expect(await sensed()).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'fighter', level: 1 });
    expect(await sensed()).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  });
});
