import { expect, Locator, Page, test } from '@playwright/test';

import { chatInput, expectChatText, waitAppReady } from './helpers';

/** Chooses whom the chat window speaks as, by typing the name, as a settings panel may lie over it. */
async function chooseSpeaker(page: Page, name: string): Promise<void> {
  const from = page.locator('chat-window .chat-select--from');
  const search = from.locator('input[role="combobox"]');
  await search.fill(name);
  await expect(page.locator('.ng-dropdown-panel').getByRole('option', { name, exact: true })).toBeVisible();
  await search.press('Enter');
  await expect(from.locator('.ng-value-label')).toHaveText(name);
}

/**
 * Empties the chat input with the editor's own keys. Filling it with nothing presses Delete over a
 * selection the page has made, which the editor, not having read it yet, takes for the caret at
 * the end and swallows.
 */
async function clearChatInput(input: Locator): Promise<void> {
  await input.press('ControlOrMeta+a');
  await input.press('Delete');
  await expectChatText(input, '');
}

test.describe("the speaker's palette under the chat window's input", () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
  });

  test('is put there from the window, follows the speaker, and says a line pressed twice as the speaker', async ({
    page,
  }) => {
    const window = page.locator('chat-window').first();
    const docked = window.getByTestId('chat-palette-under-input');
    await expect(docked).toHaveCount(0);

    await window.locator('summary[title="チャット設定"]').click();
    await window.getByTestId('chat-palette-under-input-toggle').click();
    await expect(docked).toBeVisible();
    await expect(docked).toContainText('キャラクターとして話すと');

    await chooseSpeaker(page, 'キャラクターA');
    await expect(docked).toContainText('キャラクターA のチャットパレット');
    const line = docked.getByTestId('chat-palette-list').getByText('2d6 技能表: 技巧/照準', { exact: true });
    await expect(line).toBeVisible();

    const input = chatInput(window);
    await line.click();
    await expectChatText(input, '2d6 技能表: 技巧/照準');

    await clearChatInput(input);
    await line.dblclick({ delay: 60 });
    await expectChatText(input, '');
    const said = page.locator('chat-tab chat-message').filter({ hasText: '技能表: 技巧/照準' });
    await expect(said.first()).toContainText('キャラクターA', { timeout: 15000 });

    await docked.getByTestId('chat-palette-under-input-close').click();
    await expect(docked).toHaveCount(0);
  });
});
