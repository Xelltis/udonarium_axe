import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PictureLookService } from '@axe/application/character/picture-look.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { writePictureEffects } from '@axe/domain/character/picture-effect';
import { newStatusAilment, type StatusAilment, withRounds } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { plantStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('PictureLookService', () => {
  const POISON = 'blink:flash/green';
  const SLEEP = 'color:dark motion:sway';
  const poison: StatusAilment = { ...withRounds(newStatusAilment('毒'), 1), look: POISON };
  const sleep: StatusAilment = { ...newStatusAilment('睡眠'), look: SLEEP };
  let looks: PictureLookService;
  const made: GameCharacter[] = [];

  function piece(name: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    made.push(character);
    return character;
  }

  /** What a computation reading the piece's look sees, as the table and the panels read it. */
  function watched(character: GameCharacter) {
    const look = computed(() => looks.lookOf(character));
    const ailments = computed(() => looks.ailmentsShownOn(character));
    return { look, ailments };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    looks = TestBed.inject(PictureLookService);
    StatusAilmentCatalog.instance.ailments = [poison, sleep];
    StatusAilmentCatalog.instance.showsLooksOnPictures = true;
  });

  afterEach(() => {
    for (const character of made.splice(0)) ObjectStore.instance.remove(character);
    StatusAilmentCatalog.instance.ailments = [];
    StatusAilmentCatalog.instance.showsLooksOnPictures = false;
    StatusAilmentCatalog.forget();
  });

  it('follows a state put on and taken off, and one running out with its rounds, nobody saying so', async () => {
    const hero = piece('勇者');
    const { look, ailments } = watched(hero);
    expect(look()).toBe('');

    plantStatusAilment(hero, poison);
    await waitFor(() => look() === POISON, { description: 'the look of the state put on' });
    expect(ailments()).toEqual(['毒']);

    plantStatusAilment(hero, sleep);
    await waitFor(() => look() === 'color:dark motion:sway blink:flash/green', { description: 'both looks' });
    expect(ailments()).toEqual(['毒', '睡眠']);

    hero.buffs.expireOneRound();
    await waitFor(() => look() === SLEEP, { description: 'the look of the state left' });

    hero.buffs.delete('睡眠');
    await waitFor(() => look() === '', { description: 'no look' });
    expect(ailments()).toEqual([]);
  });

  it('follows a buff renamed deep in the data of the piece, nobody saying so', async () => {
    const hero = piece('勇者');
    plantStatusAilment(hero, poison);
    const { look, ailments } = watched(hero);
    await waitFor(() => look() === POISON);

    hero.buffs.find('毒')!.name = '解毒';
    await waitFor(() => look() === '', { description: 'the look of the buff renamed away' });
    expect(ailments()).toEqual([]);

    hero.buffs.find('解毒')!.name = '毒';
    await waitFor(() => look() === POISON, { description: 'the look of the buff renamed back' });
  });

  it('follows the room asking for the looks and taking them back', async () => {
    const hero = piece('勇者');
    plantStatusAilment(hero, poison);
    const { look } = watched(hero);
    await waitFor(() => look() === POISON);

    StatusAilmentCatalog.instance.showsLooksOnPictures = false;
    await waitFor(() => look() === '', { description: 'the looks taken back' });

    StatusAilmentCatalog.instance.showsLooksOnPictures = true;
    await waitFor(() => look() === POISON, { description: 'the looks asked for again' });
  });

  it('follows the look the room gives a state', async () => {
    const hero = piece('勇者');
    plantStatusAilment(hero, poison);
    const { look } = watched(hero);
    await waitFor(() => look() === POISON);

    StatusAilmentCatalog.instance.ailments = [{ ...poison, look: 'color:mono' }, sleep];
    await waitFor(() => look() === 'color:mono', { description: 'the look given anew' });

    StatusAilmentCatalog.instance.ailments = [{ ...poison, look: '' }, sleep];
    await waitFor(() => look() === '', { description: 'the look taken away' });
  });

  it('shows the effects laid by hand over the looks, and only those on a piece hiding its buffs', async () => {
    const hero = piece('勇者');
    plantStatusAilment(hero, sleep);
    hero.pictureEffects = 'color:sepia';
    const { look, ailments } = watched(hero);
    await waitFor(() => look() === 'color:sepia motion:sway');

    hero.hideBuff = true;
    await waitFor(() => look() === 'color:sepia', { description: 'the looks hidden with the buffs' });
    expect(ailments()).toEqual([]);

    hero.hideBuff = false;
    await waitFor(() => look() === 'color:sepia motion:sway', { description: 'the looks shown with the buffs' });
  });

  it('tells the state each look shown beneath comes from, and none of a family laid by hand, though the picture shows the same', async () => {
    const hero = piece('勇者');
    const fromStates = computed(() =>
      looks.looksFromStatesOn(hero).map((one) => `${one.from} ${writePictureEffects([one.effect])}`)
    );
    const { look } = watched(hero);
    plantStatusAilment(hero, poison);
    plantStatusAilment(hero, sleep);
    await waitFor(() => fromStates().length === 3, { description: 'the looks of both states' });
    expect(fromStates()).toEqual(['睡眠 color:dark', '睡眠 motion:sway', '毒 blink:flash/green']);

    hero.pictureEffects = 'blink:flash/green';
    await waitFor(() => fromStates().length === 2, { description: 'the family laid by hand' });
    expect(fromStates()).toEqual(['睡眠 color:dark', '睡眠 motion:sway']);
    expect(look()).toBe('color:dark motion:sway blink:flash/green');
  });

  it("shows a part its body's looks, followed as the body's states change", async () => {
    const dragon = piece('ドラゴン');
    const head = piece('頭');
    head.ridingOn = dragon.identifier;
    head.rideSeat = 'part';
    plantStatusAilment(head, poison);
    const { look, ailments } = watched(head);
    expect(look()).toBe('');

    plantStatusAilment(dragon, sleep);
    await waitFor(() => look() === SLEEP, { description: "the body's look" });
    expect(ailments()).toEqual(['睡眠']);

    dragon.hideBuff = true;
    await waitFor(() => look() === '', { description: "the body's looks hidden with its buffs" });
  });

  it('shows the effects laid by hand alone in a room keeping no list of states', () => {
    const hero = piece('勇者');
    plantStatusAilment(hero, poison);
    hero.pictureEffects = 'color:sepia';
    ObjectStore.instance.remove(StatusAilmentCatalog.instance);

    expect(looks.lookOf(hero)).toBe('color:sepia');
    expect(StatusAilmentCatalog.inRoom()).toBeNull();
  });
});
