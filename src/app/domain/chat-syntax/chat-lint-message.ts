import type { ChatDiagnostic } from '@axe/domain/chat-syntax/chat-lint';

/** Looks a message up by its key in the reader's language, filling in the values it names. */
export type LintTranslate = (key: string, params?: Record<string, string | number>) => string;

/**
 * What a finding says, in the reader's language: its own message under `feature.chat.lint.` and its
 * code, then the name it was most likely meant as where one is close, and all of it told as found in
 * what a reference brings in where it was.
 */
export function lintFindingText(found: ChatDiagnostic, translate: LintTranslate): string {
  let said = translate(`feature.chat.lint.${found.code}`, found.params ? { ...found.params } : undefined);
  if (found.nearName) said += translate('feature.chat.lint.nearName', { name: found.nearName });
  return found.via ? translate('feature.chat.lint.via', { name: found.via, finding: said }) : said;
}
