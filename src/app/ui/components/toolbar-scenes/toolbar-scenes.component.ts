import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TOOLBAR_CHOICES, ToolbarSceneService, ToolbarTurnedTo } from '@axe/application/ui/toolbar-scene.service';
import { TranslocoModule } from '@jsverse/transloco';

const LABEL_KEYS: Readonly<Record<ToolbarTurnedTo, string>> = {
  all: 'app.fab.sceneAll',
  prepare: 'app.fab.scenePrepare',
  play: 'app.fab.scenePlay',
  battle: 'app.fab.sceneBattle',
  stage: 'app.fab.sceneStage',
};

/**
 * The switch a toolbar carries between the scenes of play: the whole toolbar as it has always been
 * drawn, or the lineup for one scene.
 */
@Component({
  selector: 'ui-toolbar-scenes',
  templateUrl: './toolbar-scenes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class UiToolbarScenesComponent {
  protected readonly scenes = inject(ToolbarSceneService);
  protected readonly choices = TOOLBAR_CHOICES;
  protected readonly labelKeys = LABEL_KEYS;
}
