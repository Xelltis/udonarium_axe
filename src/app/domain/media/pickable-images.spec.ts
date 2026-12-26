import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ImageTag, SYSTEM_RESERVED_TAG } from '@axe/domain/media/image-tag';
import { pickableImages } from '@axe/domain/media/pickable-images';

const AVATAR = 'https://cdn.discordapp.com/avatars/1/a.png';

describe('pickableImages()', () => {
  const storage = ImageStorage.instance;
  const picked = (canSeeSecret: boolean, hidden?: string) =>
    pickableImages(storage.images, { canSeeSecret, hidesTag: (tag) => tag === hidden }).map(
      (image) => image.identifier
    );

  const empty = () => [...storage.images].forEach((image) => storage.delete(image.identifier));

  beforeEach(() => {
    empty();
    for (const identifier of ['fresh', 'filed', 'kept', 'locked', 'tool', AVATAR]) storage.add(identifier);
    ImageTag.create('filed').tag = '背景';
    ImageTag.create('kept').isSecret = true;
    ImageTag.create('locked').tag = 'ボス';
    ImageTag.create('tool').tag = SYSTEM_RESERVED_TAG;
  });

  afterEach(() => {
    empty();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('holds a picture nobody has filed yet beside those that are', () => {
    expect(picked(true)).toEqual(['fresh', 'filed', 'kept', 'locked']);
  });

  it('leaves out what the master keeps back, a tag kept from the seat, what the tool brought and the avatars', () => {
    expect(picked(false, 'ボス')).toEqual(['fresh', 'filed']);
  });
});
