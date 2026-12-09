import { Injectable } from '@angular/core';

/**
 * The lines a chat window was closed with half written, by the tab it showed, kept for as long as
 * the page is open: a window opened on that tab again takes its line back, so that closing the
 * window by its button, as pressing the button of a window in front does, loses nothing typed.
 */
@Injectable({ providedIn: 'root' })
export class ChatDraftService {
  private readonly kept = new Map<string, string>();

  /** Keeps the line a window showing a tab was closed with, over any kept for the tab before; a blank line keeps nothing. */
  keep(tab: string, line: string): void {
    if (line.trim()) this.kept.set(tab, line);
  }

  /** Hands back the line kept for a tab, and forgets it; empty where none is kept. */
  take(tab: string): string {
    const line = this.kept.get(tab) ?? '';
    this.kept.delete(tab);
    return line;
  }
}
