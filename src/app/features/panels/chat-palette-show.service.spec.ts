import { TestBed } from '@angular/core/testing';
import {
  type ChatPaletteHandle,
  ChatPaletteRegistryService,
} from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatPaletteShowService } from '@axe/features/panels/chat-palette-show.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPaletteShowService', () => {
  let service: ChatPaletteShowService;
  let character: GameCharacter;
  const spyOnOpening = () =>
    vi.spyOn(TestBed.inject(ObjectPanelService), 'openChatPalette').mockImplementation(() => undefined);
  let open: ReturnType<typeof spyOnOpening>;

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.chatPreferences);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(ChatPaletteShowService);
    open = spyOnOpening();
    character = GameCharacter.create('ゴブリン', 1, '');
  });

  afterEach(() => {
    character.destroy();
    localStorage.removeItem(STORAGE_KEYS.chatPreferences);
  });

  function standing(kind: ChatPaletteHandle['kind'], shows = false): ChatPaletteHandle {
    const handle: ChatPaletteHandle = {
      kind,
      openPalette: vi.fn(() => true),
      showsPalette: () => shows,
      goesAlong: () => shows,
      putPaletteAway: vi.fn(),
      bringForward: vi.fn(),
    };
    TestBed.inject(ChatPaletteRegistryService).register(handle);
    return handle;
  }

  it('gets it out in the window used last and brings that forward, or opens one where none stands', () => {
    service.show(character);
    expect(open).toHaveBeenCalledTimes(1);

    const chat = standing('chat');
    service.show(character);

    expect(chat.openPalette).toHaveBeenCalledWith(character.identifier);
    expect(chat.bringForward).toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('keeps it apart from the chat for a reader who does, in the window that stands so or a new one', () => {
    TestBed.inject(ChatPreferencesService).setPalettesApart(true);
    const chat = standing('chat');
    service.show(character);
    expect(open).toHaveBeenCalledTimes(1);

    const apart = standing('palette');
    TestBed.inject(ChatPaletteRegistryService).use(chat);
    service.show(character);

    expect(apart.openPalette).toHaveBeenCalledWith(character.identifier);
    expect(chat.openPalette).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('turns the palettes in view to the piece chosen to act with, and gets none out where none are', () => {
    const chat = standing('chat');
    service.goAlong(character);
    expect(chat.openPalette).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();

    const apart = standing('palette', true);
    TestBed.inject(ChatPaletteRegistryService).use(chat);
    service.goAlong(character);

    expect(apart.openPalette).toHaveBeenCalledWith(character.identifier);
    expect(apart.bringForward).not.toHaveBeenCalled();
  });

  it('takes it out of view again where it is asked for in view, as a slot of the hotbar does', () => {
    const chat = standing('chat', true);

    service.toggle(character);

    expect(chat.putPaletteAway).toHaveBeenCalled();
    expect(chat.openPalette).not.toHaveBeenCalled();
  });
});
