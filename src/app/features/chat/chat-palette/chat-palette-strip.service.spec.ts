import { Component, signal, viewChild, ViewContainerRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { PaletteLinePicked } from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { PalettesInStrip } from '@axe/features/chat/chat-palette/chat-palette-strip.component';
import { ChatPaletteStripService, PALETTE_STRIP_PX } from '@axe/features/chat/chat-palette/chat-palette-strip.service';
import { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { MockInstance } from 'vitest';

@Component({ template: '<ng-container #layer />', selector: 'test-layer' })
class LayerComponent {
  readonly layer = viewChild.required('layer', { read: ViewContainerRef });
}

describe('ChatPaletteStripService', () => {
  const made: GameCharacter[] = [];
  let strip: ChatPaletteStripService;
  let setStrip: MockInstance<PanelDockService['setStrip']>;
  let shell: ComponentFixture<LayerComponent>;

  /** The palettes of a chat window with one piece's out. */
  function palettesOf(name: string) {
    const piece = GameCharacter.create(name, 1, '');
    piece.chatPalette!.setPalette(`2d6 ${name}の一撃`);
    made.push(piece);
    const desk = TestBed.runInInjectionContext(() => new PaletteDesk());
    desk.open(piece.identifier);
    return {
      desk,
      pressed: signal<PaletteLinePicked | null>(null),
      press: vi.fn(),
      say: vi.fn(),
      take: vi.fn(),
      tab: () => '',
      speaker: () => '',
      speakAs: vi.fn(),
      speakAlong: vi.fn(),
      mayTake: () => true,
      putLineAwayByKey: vi.fn(),
      switchTabByKey: vi.fn(),
      hide: vi.fn(),
      letOut: vi.fn(),
      use: vi.fn(),
    } satisfies PalettesInStrip;
  }

  const drawn = () => {
    TestBed.tick();
    shell.detectChanges();
    return (shell.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="chat-palette-strip"]');
  };
  const line = () => drawn()?.querySelector<HTMLElement>('[data-testid="palette-line-put"]') ?? null;

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    setStrip = vi.spyOn(TestBed.inject(PanelDockService), 'setStrip');
    shell = TestBed.createComponent(LayerComponent);
    TestBed.inject(OverlayLayers).main = shell.componentInstance.layer();
    strip = TestBed.inject(ChatPaletteStripService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.inject(OverlayLayers).main = null;
    localStorage.removeItem(STORAGE_KEYS.chatPreferences);
    for (const piece of made.splice(0)) ObjectStore.instance.remove(piece);
  });

  it('keeps room under the table while a window has its palettes in it, and gives it back after', () => {
    const palettes = palettesOf('ゴブリン');
    expect(drawn()).toBeNull();

    strip.show(palettes);
    expect(line()!.title).toBe('2d6 ゴブリンの一撃');
    expect(setStrip).toHaveBeenLastCalledWith(PALETTE_STRIP_PX);

    strip.leave(palettes);
    expect(drawn()).toBeNull();
    expect(setStrip).toHaveBeenLastCalledWith(0);
  });

  it('has those of the window that asked last, and of the one before it as that one is done', () => {
    const [first, second] = [palettesOf('ゴブリン'), palettesOf('騎士')];
    strip.show(first);
    strip.show(second);
    expect(line()!.title).toContain('騎士');

    strip.leave(second);

    expect(line()!.title).toContain('ゴブリン');
  });

  it('hands what is pressed in it to the window whose palettes it has', () => {
    const palettes = palettesOf('ゴブリン');
    strip.show(palettes);

    line()!.click();
    drawn()!.querySelector<HTMLElement>('[data-testid="palette-speak-as"]')!.click();
    drawn()!.querySelector<HTMLElement>('[data-testid="palette-line-send"]')!.click();
    line()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    line()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true }));
    drawn()!.querySelector<HTMLElement>('[data-testid="chat-palette-strip-close"]')!.click();

    const said = expect.objectContaining({ sayers: [made[0].identifier] });
    expect(palettes.press).toHaveBeenCalledExactlyOnceWith(said);
    expect(palettes.say).toHaveBeenCalledExactlyOnceWith(said);
    expect(palettes.speakAs).toHaveBeenCalledExactlyOnceWith(made[0].identifier);
    expect(palettes.putLineAwayByKey).toHaveBeenCalledOnce();
    expect(palettes.switchTabByKey).toHaveBeenCalledExactlyOnceWith(expect.any(KeyboardEvent), 1);
    expect(palettes.hide).toHaveBeenCalledOnce();
  });

  it('is drawn higher by its edge, and as high for the next window', () => {
    vi.spyOn(TestBed.inject(PanelDockService), 'columns').mockReturnValue({
      left: 0,
      right: 472,
      top: 0,
      bottom: 0,
      under: 276,
    });
    strip.show(palettesOf('ゴブリン'));

    drawn()!
      .querySelector('[data-testid="chat-palette-strip-edge"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    TestBed.tick();

    expect(setStrip).toHaveBeenLastCalledWith(300);
    expect(TestBed.inject(ChatPreferencesService).paletteStripHeight()).toBe(300);
  });
});
