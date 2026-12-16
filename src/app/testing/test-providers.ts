import { EFFECT_STAGE_LOADER } from '@axe/application/effect/effect-stage-loader';
import { MODEL_VIEWER_LOADER } from '@axe/application/media/model-viewer-loader';
import { CLASS_SINGLETON_PROVIDERS } from '@axe/composition/class-provider';
import { CHAT_EDITOR_LOADER } from '@axe/features/chat/chat-editor/chat-editor-loader';
import { CUT_IN_WINDOW_LOADER, type CutInWindowType } from '@axe/features/media/cut-in-window-loader';

/** A light stand-in for the cut-in window, which the specs open through a stubbed panel if at all. */
class StubCutInWindow {}

/**
 * Providers shared by the specs.
 * Used as TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] }).
 *
 * The cut-in window is not loaded for real: the screen asks for it as it starts, and loading it with
 * all it brings could outlast a spec, or time out on a busy worker and fail every cut-in spec. The
 * chat input's editor never arrives either, so lines are typed into the plain box, as the specs
 * expect; drawing the editor needs measurements happy-dom does not make, so it is tried end to end.
 * What draws 3D models on their own never loads either, as happy-dom has nothing to draw them on, and
 * neither does the small stage an effect is previewed on. A spec that plays on one gives its own.
 */
export const TEST_PROVIDERS = [
  ...CLASS_SINGLETON_PROVIDERS,
  { provide: CUT_IN_WINDOW_LOADER, useValue: () => Promise.resolve(StubCutInWindow as unknown as CutInWindowType) },
  { provide: CHAT_EDITOR_LOADER, useValue: () => Promise.resolve(null) },
  { provide: MODEL_VIEWER_LOADER, useValue: () => Promise.resolve(null) },
  { provide: EFFECT_STAGE_LOADER, useValue: () => Promise.resolve(null) },
];
