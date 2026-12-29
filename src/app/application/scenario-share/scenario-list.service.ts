import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { loadConfig$ } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { fetchFile } from '@axe/core/util/fetch-file';
import {
  DEFAULT_LIST_URL,
  type ListedScenario,
  listUrlOf,
  readScenarioList,
} from '@axe/domain/scenario-share/scenario-list';

/** The largest list that is read. */
const MAX_LIST_BYTES = 2 * 1024 * 1024;

export type ScenarioListState =
  | { readonly at: 'none' }
  | { readonly at: 'fetching' }
  | { readonly at: 'read'; readonly scenarios: readonly ListedScenario[] }
  | { readonly at: 'failed' };

/** The list of scenarios this deployment offers, fetched only once somebody looks at it. */
@Injectable({ providedIn: 'root' })
export class ScenarioListService {
  private readonly url = signal<string | null>(DEFAULT_LIST_URL);
  private readonly held = signal<ScenarioListState>({ at: 'none' });
  readonly state = this.held.asReadonly();

  constructor() {
    loadConfig$.subscribe(({ config }) => this.url.set(listUrlOf(config)), inject(DestroyRef));
  }

  /** Fetches the list, unless it is held or on its way already. A deployment without one shows an empty list. */
  async look(): Promise<void> {
    if (this.held().at === 'fetching' || this.held().at === 'read') return;
    const url = this.url();
    if (url === null) {
      this.held.set({ at: 'read', scenarios: [] });
      return;
    }
    this.held.set({ at: 'fetching' });
    try {
      const file = await fetchFile(url, { maxBytes: MAX_LIST_BYTES });
      const scenarios = readScenarioList(await file.text(), url);
      this.held.set(scenarios ? { at: 'read', scenarios } : { at: 'failed' });
    } catch (reason) {
      Logger.warn('[ScenarioList] could not fetch the list', reason);
      this.held.set({ at: 'failed' });
    }
  }
}
