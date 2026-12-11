import { InjectionToken } from '@angular/core';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import type { ChohanSceneModule } from '@axe/infrastructure/chohan-3d/chohan-scene-port';

/** Loads what draws the chō-han table in 3D, or gives null where it cannot be loaded. */
export type ChohanSceneLoader = () => Promise<ChohanSceneModule | null>;

/** Loads the module that draws the chō-han table, which holds three.js and so is loaded only when one is shown. */
function loadChohanScene(): Promise<ChohanSceneModule | null> {
  return trackLazyLoad(import('@axe/infrastructure/chohan-3d/chohan-scene')).then(
    (scene: ChohanSceneModule) => scene,
    () => null
  );
}

/** How the chō-han table loads what draws it in 3D, which a spec gives a stand-in for. */
export const CHOHAN_SCENE_LOADER = new InjectionToken<ChohanSceneLoader>('CHOHAN_SCENE_LOADER', {
  providedIn: 'root',
  factory: () => loadChohanScene,
});
