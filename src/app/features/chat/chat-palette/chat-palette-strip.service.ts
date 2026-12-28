import { ComponentRef, computed, effect, inject, Injectable, Injector, signal, untracked } from '@angular/core';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import {
  ChatPaletteStripComponent,
  type PalettesInStrip,
} from '@axe/features/chat/chat-palette/chat-palette-strip.component';

/** How high the strip of palettes under the table is until the reader draws its edge, in px. */
export const PALETTE_STRIP_PX = 288;

/**
 * The strip under the table that has the palettes of a chat window docked at the side of the screen: the
 * window's own height goes to its log, and the width under the table to the lines. One strip stands at a
 * time, for the window that asked for it last; as that one takes its palettes back, for the one before it.
 */
@Injectable({ providedIn: 'root' })
export class ChatPaletteStripService {
  private readonly dock = inject(PanelDockService);
  private readonly overlays = inject(OverlayLayers);
  private readonly preferences = inject(ChatPreferencesService);

  private readonly asking = signal<readonly PalettesInStrip[]>([]);
  private readonly drawn = computed(() => this.asking().at(-1) ?? null);
  private strip: ComponentRef<ChatPaletteStripComponent> | null = null;

  /** How high the strip is asked to be, as the reader left it. */
  private readonly height = signal(this.preferences.paletteStripHeight() ?? PALETTE_STRIP_PX);

  constructor() {
    effect(
      () => {
        const palettes = this.drawn();
        this.dock.setStrip(palettes ? this.height() : 0);
        untracked(() => this.draw(palettes));
      },
      { injector: inject(Injector) }
    );
  }

  /** Has the palettes of a window stand in the strip. */
  show(palettes: PalettesInStrip): void {
    this.asking.update((asking) => [...asking.filter((one) => one !== palettes), palettes]);
  }

  /** Has them stand there no longer. */
  leave(palettes: PalettesInStrip): void {
    if (this.asking().includes(palettes)) this.asking.update((asking) => asking.filter((one) => one !== palettes));
  }

  private draw(palettes: PalettesInStrip | null): void {
    if (!palettes) {
      this.strip?.destroy();
      this.strip = null;
      return;
    }
    this.strip ??= this.make();
    this.strip?.setInput('palettes', palettes);
  }

  private make(): ComponentRef<ChatPaletteStripComponent> | null {
    const layer = this.overlays.main;
    if (!layer) return null;
    const strip = layer.createComponent(ChatPaletteStripComponent, { index: layer.length, injector: layer.injector });
    strip.instance.resized.subscribe((height) => this.height.set(height));
    strip.instance.released.subscribe((height) => {
      this.height.set(height);
      this.preferences.setPaletteStripHeight(height);
    });
    return strip;
  }
}
