import type { SkinMode } from '@axe/domain/ui/skin-palette';

/**
 * What the panels of the standard skin are made of, on each ladder. It stands apart from the rest of
 * what that skin wears (see `STANDARD_TOKENS`), which only the panel of skins reads: this is wanted as
 * the page starts, for the chat bubbles to be worked out against.
 */
export const STANDARD_ELEVATED: Readonly<Record<SkinMode, string>> = { light: '#e8dded', dark: '#21262d' };
