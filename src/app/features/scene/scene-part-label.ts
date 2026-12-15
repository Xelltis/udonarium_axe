import type { BoardScenePart } from '@axe/domain/scene/board-scene-parts';

/**
 * The key of the words a part of a scene goes by. The space the voices of the call ring in goes by
 * the call's own words, which ship with the call, so a build without it carries none of them.
 */
export function scenePartLabelKey(part: BoardScenePart): string {
  return part === 'voiceSpace' ? 'voice.roomSpace.label' : `feature.scene.part.${part}`;
}
