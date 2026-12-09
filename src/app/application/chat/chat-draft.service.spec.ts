import { TestBed } from '@angular/core/testing';
import { ChatDraftService } from '@axe/application/chat/chat-draft.service';

describe('ChatDraftService', () => {
  let drafts: ChatDraftService;

  beforeEach(() => {
    drafts = TestBed.inject(ChatDraftService);
  });

  it('hands back the line kept for a tab once, and nothing for another tab', () => {
    drafts.keep('main', 'half written');

    expect(drafts.take('other')).toBe('');
    expect(drafts.take('main')).toBe('half written');
    expect(drafts.take('main')).toBe('');
  });

  it('keeps the later of two lines for a tab, and keeps nothing for a blank one', () => {
    drafts.keep('main', 'first');
    drafts.keep('main', 'second');
    drafts.keep('main', '  ');

    expect(drafts.take('main')).toBe('second');
  });
});
