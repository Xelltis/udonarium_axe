import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { SYSTEM_CHAT_TAB_NAME } from '@axe/domain/chat/constants';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('ChatTabNameService', () => {
  let names: ChatTabNameService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    names = TestBed.inject(ChatTabNameService);
  });

  function speak(lang: string): void {
    TestBed.inject(TranslocoService).setActiveLang(lang);
  }

  it('names the system tab in the reader language, keeping the name every seat stores it under', () => {
    const system = ChatTabList.instance.ensureSystemTab();

    expect(names.nameOf(system)).toBe('システム');
    speak('en');
    expect(names.nameOf(system)).toBe('System');
    speak('ko');
    expect(names.nameOf(system)).toBe('시스템');
    expect(system.name).toBe(SYSTEM_CHAT_TAB_NAME);
  });

  it('names every other tab as the room named it, one the room called システム among them', () => {
    const talk = ChatTabList.instance.addChatTab('雑談');
    const lookalike = ChatTabList.instance.addChatTab(SYSTEM_CHAT_TAB_NAME);
    speak('en');

    expect(names.nameOf(talk)).toBe('雑談');
    expect(names.nameOf(lookalike)).toBe(SYSTEM_CHAT_TAB_NAME);
  });

  it('names a tab of a log by whether it is the system tab', () => {
    speak('en');

    expect(names.nameOf({ name: SYSTEM_CHAT_TAB_NAME, isSystemTab: true })).toBe('System');
    expect(names.nameOf({ name: 'メインタブ' })).toBe('メインタブ');
  });

  it('gives a computed reading it the name again once the language is switched', () => {
    const system = ChatTabList.instance.ensureSystemTab();
    const shown = TestBed.runInInjectionContext(() => computed(() => names.nameOf(system)));
    expect(shown()).toBe('システム');

    speak('en');

    expect(shown()).toBe('System');
  });
});
