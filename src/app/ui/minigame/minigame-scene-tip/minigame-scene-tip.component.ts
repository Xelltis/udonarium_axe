import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { MinigameSceneTip } from '@axe/ui/minigame/minigame-scene-pointer';

/** How near the top of the scene the pointer may be before the words go below it rather than above, in CSS pixels. */
const ROOM_ABOVE = 64;

/**
 * The words by the pointer over a game's scene: what the point under it is, the odds or who alone may
 * press it beside that, and what a press does. They sit above the pointer, or below it near the top,
 * and slide sideways the nearer it is to an edge so as to stay within the scene. Put it inside the box
 * the scene's canvas fills.
 */
@Component({
  selector: 'minigame-scene-tip',
  templateUrl: './minigame-scene-tip.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class MinigameSceneTipComponent {
  readonly tip = input.required<MinigameSceneTip>();

  protected readonly transform = computed(() => {
    const { x, y, width } = this.tip();
    const across = width > 0 ? Math.min(Math.max(x / width, 0), 1) * 100 : 50;
    const upright = y < ROOM_ABOVE ? '22px' : 'calc(-100% - 14px)';
    return `translate(-${across.toFixed(1)}%, ${upright})`;
  });
}
