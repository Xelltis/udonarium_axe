import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatPaletteRegistryService } from '@axe/application/chat/chat-palette-registry.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { NpcDragService } from '@axe/application/tabletop/npc-drag.service';
import { NpcBarService } from '@axe/application/ui/npc-bar.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { isInStore, ObjectStore } from '@axe/core/sync/object-store';
import { matchesSearchText, normalizeSearchText, splitSearchTerms } from '@axe/core/util/text-search';
import { GameCharacter } from '@axe/domain/character/game-character';
import { inNpcBarScope, NPC_BAR_SCOPES, NpcBarScope } from '@axe/domain/character/npc-bar-scope';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'npc-bar',
  templateUrl: './npc-bar.component.html',
  host: { class: 'contents' },
  imports: [FormsModule, SafePipe, TranslocoModule],
})
export class NpcBarComponent {
  protected readonly barService = inject(NpcBarService);
  protected readonly drag = inject(NpcDragService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly panelService = inject(PanelService);
  private readonly registry = inject(ChatPaletteRegistryService);
  private readonly t = inject(TRANSLATE_FN);

  readonly npcs = computed<GameCharacter[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const all = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    for (const c of all) this.objectChange.versionOf(c.identifier)();
    return all.filter((c) => c.isNpc && inNpcBarScope('all', c.location.name));
  });

  protected readonly scopes = NPC_BAR_SCOPES;

  /** How many NPCs each scope lists, shown on the button that picks it. */
  readonly scopeCounts = computed<Record<NpcBarScope, number>>(() => {
    const npcs = this.npcs();
    const onTable = npcs.filter((npc) => inNpcBarScope('table', npc.location.name)).length;
    return { all: npcs.length, table: onTable, away: npcs.length - onTable };
  });

  /** The NPCs the scope picked lists, before the search narrows them. */
  readonly scopedNpcs = computed<GameCharacter[]>(() => {
    const scope = this.barService.scope();
    return this.npcs().filter((npc) => inNpcBarScope(scope, npc.location.name));
  });

  readonly search = signal('');

  readonly filteredNpcs = computed<GameCharacter[]>(() => {
    const terms = splitSearchTerms(this.search());
    if (terms.length < 1) return this.scopedNpcs();
    return this.scopedNpcs().filter((npc) => matchesSearchText(normalizeSearchText(npc.name), terms));
  });

  /**
   * What the bar says where it lists nobody: that nothing is registered, that the scope picked holds
   * nobody, or that the search matches nobody.
   */
  protected readonly emptyKey = computed(() => {
    if (this.npcs().length < 1) return 'feature.gmTools.npcBar.empty';
    if (this.scopedNpcs().length < 1) {
      return this.barService.scope() === 'table'
        ? 'feature.gmTools.npcBar.emptyScope_table'
        : 'feature.gmTools.npcBar.emptyScope_away';
    }
    return 'feature.gmTools.npcBar.noMatch';
  });

  protected select(npc: GameCharacter): void {
    const active = this.registry.active();
    if (active) {
      active.setCharacterById(npc.identifier);
      return;
    }
    this.panelService.openLazy(
      () => import('@axe/features/chat/chat-palette/chat-palette.component').then((m) => m.ChatPaletteComponent),
      {
        title: this.t('feature.character.panel.chatPaletteWithName', { name: npc.name }),
        width: 760,
        height: 500,
        left: 120,
        top: 120,
        stillWanted: () => isInStore(npc),
      },
      (component) => component.character.set(npc)
    );
  }

  protected imageUrl(npc: GameCharacter): string {
    return npc.imageFile?.url ?? '';
  }

  protected unregister(npc: GameCharacter): void {
    npc.isNpc = false;
    npc.update();
  }
}
