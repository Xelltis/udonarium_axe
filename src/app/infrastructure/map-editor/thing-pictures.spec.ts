import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { placeableModelTopUrl } from '@axe/domain/tabletop/placeable-models';
import { thingPictureUrls } from '@axe/infrastructure/map-editor/thing-pictures';

const thing = (model: string, images: Partial<SceneThing['look']['images']> = {}): SceneThing =>
  ({ look: { model, images: { top: '', floor: '', wall: '', ...images } } }) as SceneThing;

describe('the pictures things are drawn by from above', () => {
  it('reads that of each model once, and the faces of what stands as a box', () => {
    const urls = thingPictureUrls(
      [thing('prop_longTable'), thing('prop_longTable'), thing('', { floor: 'top of it', wall: 'gone' })],
      (id) => (id === 'top of it' ? 'blob:top' : null)
    );

    expect(urls.filter((url) => url === placeableModelTopUrl('prop_longTable'))).toHaveLength(1);
    expect(urls).toContain('blob:top');
    expect(urls).not.toContain('gone');
  });
});
