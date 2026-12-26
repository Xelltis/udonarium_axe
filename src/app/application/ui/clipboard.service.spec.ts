import { TestBed } from '@angular/core/testing';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { Mock } from 'vitest';

describe('ClipboardService', () => {
  let service: ClipboardService;
  let said: Mock<SnackbarService['show']>;
  let copyCommand: Mock<() => boolean>;
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const execCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');

  function giveClipboard(value: unknown): void {
    Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(ClipboardService);
    said = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => undefined);
    copyCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: copyCommand, configurable: true });
  });

  afterEach(() => {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    if (execCommand) Object.defineProperty(document, 'execCommand', execCommand);
    else Reflect.deleteProperty(document, 'execCommand');
  });

  it('writes the words to the clipboard', async () => {
    const writeText = vi.fn(async () => undefined);
    giveClipboard({ writeText });

    expect(await service.copy('2d6+3')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('2d6+3');
    expect(copyCommand).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalled();
  });

  it('copies through the page where there is no clipboard, giving the keyboard back to what held it', async () => {
    giveClipboard(undefined);
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    let copied = '';
    copyCommand.mockImplementation(() => {
      copied = document.querySelector('textarea')?.value ?? '';
      return true;
    });

    expect(await service.copy('2d6+3')).toBe(true);
    expect(copied).toBe('2d6+3');
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(said).not.toHaveBeenCalled();
    field.remove();
  });

  it('says so where the words could be copied neither way', async () => {
    giveClipboard({ writeText: vi.fn(() => Promise.reject(new Error('refused'))) });
    copyCommand.mockReturnValue(false);

    expect(await service.copy('2d6+3')).toBe(false);
    expect(said).toHaveBeenCalledTimes(1);
  });
});
