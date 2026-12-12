import { InjectionToken } from '@angular/core';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import type { SicboSceneModule } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';

/** Loads what draws the sic bo table in 3D, or gives null where it cannot be loaded. */
export type SicboSceneLoader = () => Promise<SicboSceneModule | null>;

/** Loads the module that draws the sic bo table, which holds three.js and so is loaded only when one is shown. */
function loadSicboScene(): Promise<SicboSceneModule | null> {
  return trackLazyLoad(import('@axe/infrastructure/sicbo-3d/sicbo-scene')).then(
    (scene: SicboSceneModule) => scene,
    () => null
  );
}

/** How the sic bo table loads what draws it in 3D, which a spec gives a stand-in for. */
export const SICBO_SCENE_LOADER = new InjectionToken<SicboSceneLoader>('SICBO_SCENE_LOADER', {
  providedIn: 'root',
  factory: () => loadSicboScene,
});
