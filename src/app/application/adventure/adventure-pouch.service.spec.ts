import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept } from '@axe/domain/adventure/run-records';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { ADVENTURE_PROVIDERS, floorInFight, guestOf, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventurePouchService', () => {
  let party: AdventurePartyService;
  let store: ObjectStore;
  let said: string[];
  const fire = vi.fn<EffectCastService['fire']>();

  beforeEach(() => {
    fire.mockReset().mockReturnValue(null);
    TestBed.configureTestingModule({
      providers: [...ADVENTURE_PROVIDERS, { provide: EffectCastService, useValue: { fire } }],
    });
    createDefaultEffectPresets();
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    party = TestBed.inject(AdventurePartyService);
    TestBed.inject(AdventureFightService).draw = () => 0.5;
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function carrying(items: Record<string, number>, row = 'ab.'): Promise<LittleFloor> {
    const floor = littleFloor([row]);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    floor.run.pouch = writeRunPouch({ gold: 5, items, worn: {} });
    return floor;
  }

  const have = ({ run, piece }: LittleFloor, letter: string, doing: PartyDoing, what: string) =>
    party.obey(run, { doing, who: piece(letter).sceneKey, what }, PeerCursor.myCursor);
  const fieldOf = ({ piece }: LittleFloor, letter: string, field: 'hp' | 'ac') => rulesFieldOf(piece(letter), field)!;
  const paletteOf = ({ piece }: LittleFloor, letter: string) => piece(letter).chatPalette!.getPalette().join('\n');

  it('has a potion give hit points back, one lying down getting up by it, at no cost to a turn', async () => {
    const floor = await carrying({ 'potion-of-healing': 2 });
    const hp = fieldOf(floor, 'a', 'hp');
    hp.currentValue = 0;
    floor.piece('a').downed = '1';
    have(floor, 'a', 'drink', 'potion-of-healing');

    expect([Number(hp.currentValue), floor.piece('a').downed]).toEqual([8, '']);
    expect(readRunPouch(floor.run.pouch)).toEqual({ gold: 5, items: { 'potion-of-healing': 1 }, worn: {} });
    expect(readFightersKept(floor.run.fighters)).toEqual({ [floor.piece('a').sceneKey]: {} });
    expect(said).toEqual(['aの回復の薬、aのHPが8回復、aが目を覚ました、aの「気絶」が解けた']);
    expect(fire.mock.calls.map(([{ identifier }, targets]) => [identifier, targets.map(({ name }) => name)])).toEqual([
      ['EffectPreset_heal_2', ['a']],
    ]);
  });

  it('wastes none on one who lacks nothing, and drinks none that is not there', async () => {
    const floor = await carrying({ 'potion-of-healing': 1, 'shield-1': 1 });
    const { pouch } = floor.run;
    have(floor, 'a', 'drink', 'potion-of-healing');
    have(floor, 'a', 'drink', 'shield-1');
    fieldOf(floor, 'a', 'hp').currentValue = 1;
    have(floor, 'a', 'drink', 'potion-of-greater-healing');
    expect([floor.run.pouch, said]).toEqual([pouch, []]);
  });

  it('keeps what a potion gives until the fight after it', async () => {
    const floor = await carrying({ 'potion-of-resistance/fire': 1 });
    have(floor, 'b', 'drink', 'potion-of-resistance/fire');
    const [effect] = readFightersKept(floor.run.fighters)[floor.piece('b').sceneKey].effects!;
    expect(effect).toMatchObject({ name: 'potion-of-resistance/fire', boon: { resists: ['fire'] } });
    expect(said).toEqual(['bの耐性の薬（火）']);
    expect(
      floor
        .piece('b')
        .buffs.list()
        .map(({ name }) => name)
    ).toEqual(['耐性の薬（火）']);
  });

  it('has something worn written on the sheet of one of the books’, and taken off it again', async () => {
    const floor = await carrying({ 'weapon-1/Longsword': 1, 'flame-tongue/Longsword': 1, 'shield-1': 1 });
    const ac = fieldOf(floor, 'a', 'ac');
    ac.value = Number(ac.value) + 2;
    const before = { ac: Number(ac.value), palette: paletteOf(floor, 'a') };
    expect(before.palette).toContain('1d20+5 長剣');

    have(floor, 'a', 'putOn', 'shield-1');
    have(floor, 'a', 'putOn', 'weapon-1/Longsword');
    expect(Number(ac.value)).toBe(before.ac + 1);
    expect(paletteOf(floor, 'a')).toContain('1d20+6 長剣');
    expect(readRunPouch(floor.run.pouch).worn).toEqual({
      [floor.piece('a').sceneKey]: ['shield-1', 'weapon-1/Longsword'],
    });

    have(floor, 'a', 'putOn', 'flame-tongue/Longsword');
    expect(paletteOf(floor, 'a')).toContain('2d6 長剣 火');
    expect(readRunPouch(floor.run.pouch).items).toEqual({ 'weapon-1/Longsword': 1 });

    have(floor, 'a', 'takeOff', 'flame-tongue/Longsword');
    have(floor, 'a', 'takeOff', 'shield-1');
    expect({ ac: Number(ac.value), palette: paletteOf(floor, 'a') }).toEqual(before);
    expect(said).toEqual([
      'aが盾+1を装備しました',
      'aが長剣+1を装備しました',
      'aが炎の舌（長剣）を装備しました',
      'aが炎の舌（長剣）を外しました',
      'aが盾+1を外しました',
    ]);
  });

  it('puts on nothing that is no good to somebody, and takes off nothing they do not wear', async () => {
    const floor = await carrying({ 'wand-of-the-war-mage-1': 1, 'cloak-of-protection': 1 });
    const { pouch } = floor.run;
    have(floor, 'a', 'putOn', 'wand-of-the-war-mage-1');
    have(floor, 'a', 'putOn', 'ring-of-protection');
    have(floor, 'a', 'takeOff', 'cloak-of-protection');
    expect([floor.run.pouch, said]).toEqual([pouch, []]);
  });

  it('has one of somebody’s own go by what they wear and leaves their sheet as it is', async () => {
    const floor = await carrying({ 'cloak-of-protection': 1 });
    const own = guestOf('客');
    own.location = { name: 'table', x: 100, y: 0 };
    own.rulesKey = writeRulesKey({ edition: '5.2.1', own: true });
    const [mark] = markForScenes([own], [own]);
    const { run } = floor;
    run.heroes = JSON.stringify([mark]);
    const sheet = own.detailDataElement!.toXml();
    const acOf = () => TestBed.inject(AdventureBoardService).read(run)!.cast[0].fighter.creature.ac;
    const bare = acOf();
    party.obey(run, { doing: 'putOn', who: mark, what: 'cloak-of-protection' }, PeerCursor.myCursor);

    expect(readRunPouch(run.pouch).worn).toEqual({ [mark]: ['cloak-of-protection'] });
    expect(acOf()).toBe(bare + 1);
    expect(own.detailDataElement!.toXml()).toBe(sheet);
  });

  it('changes nothing while a fight is on', async () => {
    const floor = await floorInFight(['ab.G']);
    floor.run.pouch = writeRunPouch({ gold: 0, items: { 'shield-1': 1, 'potion-of-healing': 1 }, worn: {} });
    const { pouch } = floor.run;
    said.length = 0;
    fieldOf(floor, 'b', 'hp').currentValue = 1;
    have(floor, 'b', 'drink', 'potion-of-healing');
    have(floor, 'b', 'putOn', 'shield-1');
    expect([floor.run.pouch, said]).toEqual([pouch, []]);
  });
});
