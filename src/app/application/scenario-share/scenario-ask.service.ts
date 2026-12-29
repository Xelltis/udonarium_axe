import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { asksForScenario, parseScenarioLink, type ScenarioLink } from '@axe/domain/scenario-share/scenario-link';

/** What the page is asked to start on: a scenario of some site, or one whose address cannot be used. */
export type ScenarioAsked = ScenarioLink | 'unusable';

/**
 * Whether somebody is to be shown the door of a scenario: the page was opened by its link, or it was picked from the
 * list. What the door does is fetched with it, so that a page asked for none fetches nothing.
 */
@Injectable({ providedIn: 'root' })
export class ScenarioAskService {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly held = signal<ScenarioAsked | null>(this.askedByAddress());

  /** The scenario asked for and not yet started or turned down. */
  readonly asked = this.held.asReadonly();
  /** Whether the door stands on the screen, which it does on past the start, with the first steps of the scenario. */
  readonly standing = signal(this.held() !== null);

  ask(link: ScenarioLink): void {
    this.held.set(link);
    this.standing.set(true);
  }

  /** Takes the question away, and the link off the page's address, which would ask it again on a reload. */
  settle(): void {
    this.held.set(null);
    const page = this.window;
    if (page && asksForScenario(page.location.hash)) {
      page.history.replaceState(null, '', page.location.pathname + page.location.search);
    }
  }

  private askedByAddress(): ScenarioAsked | null {
    const hash = this.window?.location.hash ?? '';
    return asksForScenario(hash) ? (parseScenarioLink(hash) ?? 'unusable') : null;
  }
}
