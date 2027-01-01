import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { placeableModelTopUrl, wallCapUrl } from '@axe/domain/tabletop/placeable-models';
import { getRasterImage } from '@axe/infrastructure/map-editor/raster-image';
import type { ThingPictures } from '@axe/infrastructure/map-editor/render-things';

/** Where a picture held in the room is, by its identifier. */
type UrlOf = (identifier: string) => string | null | undefined;

/** Where the pictures things are drawn by from above are read from, each once. */
export function thingPictureUrls(things: readonly SceneThing[], urlOf: UrlOf): string[] {
  const urls = things.flatMap(({ look }) => {
    const model = bundledNameOf(look.model);
    if (model) return [placeableModelTopUrl(model), wallCapUrl(model)];
    return [look.images.top, look.images.floor, look.images.wall].map((face) => (face ? urlOf(face) : null));
  });
  return [...new Set(urls.filter((url): url is string => !!url))];
}

/** The pictures things are drawn by from above, of those read already; one that is not is left out of the drawing. */
export function readThingPictures(urlOf: UrlOf): ThingPictures {
  const read = (url: string | null | undefined) => (url ? getRasterImage(url) : null);
  return {
    modelTop: (model) => read(placeableModelTopUrl(bundledNameOf(model))),
    wallCap: (kit) => read(wallCapUrl(kit)),
    picture: (identifier) => read(urlOf(identifier)),
  };
}
