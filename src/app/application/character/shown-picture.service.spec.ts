import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ShownPictureService } from '@axe/application/character/shown-picture.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CharacterTemplateFactory } from '@axe/domain/character/character-template-factory';
import { GameCharacter } from '@axe/domain/character/game-character';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('ShownPictureService', () => {
  let shown: ShownPictureService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    shown = TestBed.inject(ShownPictureService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    for (const identifier of ['dragon', 'wyvern']) ImageStorage.instance.delete(identifier);
  });

  function picture(identifier: string): string {
    ImageStorage.instance.add({
      identifier,
      name: `${identifier}.png`,
      type: 'image/png',
      blob: null,
      url: `blob:${identifier}`,
      thumbnail: { type: '', blob: null, url: '' },
    });
    return identifier;
  }

  /** Lets the notices of a change made just now go out, as they do once the task it was made in ends. */
  async function noticed(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
  }

  it('gives the picture the piece shows', () => {
    const body = GameCharacter.create('ドラゴン', 2, picture('dragon'));

    expect(shown.imageFileOf(body)).toBe(body.imageFile);
    expect(shown.imageFileOf(body).url).toBe('blob:dragon');
  });

  it('looks through the sheet once for every reader while neither the piece nor the files change', () => {
    const body = GameCharacter.create('ドラゴン', 2, picture('dragon'));
    const looked = vi.spyOn(GameCharacter.prototype, 'shownImageIdentifier', 'get');

    shown.imageFileOf(body);
    shown.imageFileOf(body);
    shown.imageFileOf(body);

    expect(looked).toHaveBeenCalledTimes(1);
  });

  it('gives the picture the piece has come to show once the change to it is told of', async () => {
    const body = GameCharacter.create('ドラゴン', 2, picture('dragon'));
    picture('wyvern');
    shown.imageFileOf(body);

    body.imageDataElement!.getFirstElementByName('imageIdentifier')!.value = 'wyvern';
    await noticed();

    expect(shown.imageFileOf(body).url).toBe('blob:wyvern');
  });

  it('gives the image of a picture that comes later without looking through the sheet again', () => {
    const body = GameCharacter.create('ドラゴン', 2, 'wyvern');
    const looked = vi.spyOn(GameCharacter.prototype, 'shownImageIdentifier', 'get');
    expect(shown.imageFileOf(body).url).toBe('');

    picture('wyvern');
    TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);

    expect(shown.imageFileOf(body).url).toBe('blob:wyvern');
    expect(looked).toHaveBeenCalledTimes(1);
  });

  it('tells where the picture the piece shows is read from, following that picture and not the other files', () => {
    const body = GameCharacter.create('ドラゴン', 2, 'wyvern');
    const files = TestBed.inject(ObjectChangeService).fileVersion;
    let reckoned = 0;
    const url = computed(() => {
      reckoned++;
      return shown.urlOf(body);
    });
    expect(url()).toBe('');

    picture('dragon');
    files.update((version) => version + 1);
    expect(url()).toBe('');
    expect(reckoned).toBe(1);

    picture('wyvern');
    files.update((version) => version + 1);
    expect(url()).toBe('blob:wyvern');
    expect(reckoned).toBe(2);
  });

  it('tells where the picture the piece has come to show is read from once the change to it is told of', async () => {
    const body = GameCharacter.create('ドラゴン', 2, picture('dragon'));
    picture('wyvern');
    const url = computed(() => shown.urlOf(body));
    expect(url()).toBe('blob:dragon');

    body.imageDataElement!.getFirstElementByName('imageIdentifier')!.value = 'wyvern';
    await noticed();

    expect(url()).toBe('blob:wyvern');
  });

  it('works out a piece made again under the same identifier afresh', () => {
    const first = GameCharacter.create('ドラゴン', 2, picture('dragon'));
    shown.imageFileOf(first);
    ObjectStore.instance.remove(first);
    const again = new GameCharacter(first.identifier);
    again.createDataElements();
    again.initialize();
    CharacterTemplateFactory.createDefault(again, 'ワイバーン', 1, picture('wyvern'));

    expect(shown.imageFileOf(again).url).toBe('blob:wyvern');
  });
});
