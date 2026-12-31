import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { GlideWay, ViewGlide } from '@axe/features/map-editor/editor/map-editor-glide';
import { TranslocoModule } from '@jsverse/transloco';

interface PadHold {
  readonly id: string;
  readonly icon: string;
  readonly way: GlideWay;
  /** Where it stands on the pad. */
  readonly place: string;
}

/**
 * What the view of a map in three dimensions is moved by without knowing any key: arrows to go over the floor, buttons
 * to turn about what is in the middle and to come nearer, each for as long as it is held, and a grip in the middle that
 * drags the floor along.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-view-pad',
  templateUrl: './map-editor-view-pad.component.html',
  host: {
    class:
      'bg-ui-panel border-ui-border-panel rounded-ui shadow-ui-md grid grid-cols-3 grid-rows-3 border border-solid p-1',
    role: 'group',
    'data-testid': 'map-editor-pad',
  },
  imports: [TranslocoModule],
})
export class MapEditorViewPadComponent {
  readonly glide = input.required<ViewGlide>();
  /** The grip was taken hold of, for the floor to be dragged by. */
  readonly grabbed = output<PointerEvent>();

  protected readonly holds: readonly PadHold[] = [
    { id: 'turnLeft', icon: 'rotate_left', way: { turn: 1 }, place: 'col-start-1 row-start-1' },
    { id: 'ahead', icon: 'keyboard_arrow_up', way: { ahead: 1 }, place: 'col-start-2 row-start-1' },
    { id: 'turnRight', icon: 'rotate_right', way: { turn: -1 }, place: 'col-start-3 row-start-1' },
    { id: 'left', icon: 'keyboard_arrow_left', way: { right: -1 }, place: 'col-start-1 row-start-2' },
    { id: 'right', icon: 'keyboard_arrow_right', way: { right: 1 }, place: 'col-start-3 row-start-2' },
    { id: 'further', icon: 'remove', way: { nearer: -1 }, place: 'col-start-1 row-start-3' },
    { id: 'back', icon: 'keyboard_arrow_down', way: { ahead: -1 }, place: 'col-start-2 row-start-3' },
    { id: 'nearer', icon: 'add', way: { nearer: 1 }, place: 'col-start-3 row-start-3' },
  ];

  /** Goes the way of a button until the finger or the mouse that holds it is lifted, wherever that is. */
  protected hold(press: PointerEvent, { id, way }: PadHold): void {
    if (press.button !== 0) return;
    const by = `pad ${id}`;
    const glide = this.glide();
    glide.hold(by, way);
    const page = (press.target as Element).ownerDocument;
    const lift = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      for (const kind of ['pointerup', 'pointercancel'] as const) page.removeEventListener(kind, lift, true);
      glide.letGo(by);
    };
    for (const kind of ['pointerup', 'pointercancel'] as const) page.addEventListener(kind, lift, true);
  }

  /** Goes a little way at a press of a key on the button, which nothing holds. */
  protected tap(event: MouseEvent, { id, way }: PadHold): void {
    if (event.detail > 0) return;
    this.glide().hold(`pad ${id}`, way);
    this.glide().letGo(`pad ${id}`);
  }

  protected grab(press: PointerEvent): void {
    if (press.button === 0) this.grabbed.emit(press);
  }
}
