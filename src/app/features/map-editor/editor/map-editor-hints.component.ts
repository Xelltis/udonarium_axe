import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { editorHints } from '@axe/domain/map-editor/editor-hints';
import { keyboardShortcutsOf, shortcutKeysText } from '@axe/domain/ui/keyboard-shortcuts';
import { MapEditorGardens } from '@axe/features/map-editor/editor/map-editor-gardens';
import { MapEditorLooks } from '@axe/features/map-editor/editor/map-editor-looks';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorSteps } from '@axe/features/map-editor/editor/map-editor-steps';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What a hand may do over the map just now, on one line at its foot, which goes by the tool in hand; and the
 * whole list of keys the editor hears, laid open over it by the button at its end.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-hints',
  templateUrl: './map-editor-hints.component.html',
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class MapEditorHintsComponent {
  private readonly state = inject(MapEditorState);
  private readonly things = inject(MapEditorThings);
  private readonly rooms = inject(MapEditorRooms);
  private readonly gardens = inject(MapEditorGardens);
  private readonly looks = inject(MapEditorLooks);
  private readonly steps = inject(MapEditorSteps);
  private readonly storeys = inject(MapEditorStoreys);
  private readonly viewport = inject(ViewportService);

  readonly in3d = input(false);

  protected readonly hints = computed(() =>
    editorHints({
      tool: this.state.tool(),
      lineKind: this.state.lineKind(),
      holding: this.things.inHand() !== null,
      laying: this.things.laying(),
      picked: this.things.picked().length > 0 || this.rooms.room() !== null || this.gardens.garden() !== null,
      byBox: this.looks.way() === 'box',
      ground: this.steps.shape(),
      in3d: this.in3d(),
      storeys: this.storeys.count() > 1,
      byTouch: !this.viewport.canHover(),
    })
  );

  protected readonly listed = signal(false);
  /** What is done with the mouse and with fingers whatever the tool, ahead of the keys in the list. */
  protected readonly always = [
    { id: 'wheel', move: 'wheel' },
    { id: 'heldWheel', move: 'shiftWheel' },
    { id: 'rightDrag', move: 'rightDrag' },
    { id: 'middleDrag', move: 'middleDrag' },
    { id: 'shiftRightDrag', move: 'shiftRightDrag' },
    { id: 'altDrag', move: 'altDrag' },
    { id: 'shiftDrag', move: 'shiftDrag' },
    { id: 'alt', move: 'alt' },
    { id: 'shiftPress', move: 'shiftPress' },
    { id: 'pinch', move: 'pinch' },
    { id: 'twist', move: 'twist' },
    { id: 'upDown', move: 'upDown' },
    { id: 'thenOne', move: 'thenOne' },
  ];
  protected readonly shortcuts = keyboardShortcutsOf('mapEditor').map((shortcut) => ({
    id: shortcut.id,
    keys: shortcutKeysText(shortcut),
    pointerKey: shortcut.pointer ? `feature.keyboard.pointer.${shortcut.pointer}` : null,
    labelKey: shortcut.labelKey,
  }));
}
