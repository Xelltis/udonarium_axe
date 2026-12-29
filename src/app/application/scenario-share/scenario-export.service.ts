import { inject, Injectable } from '@angular/core';
import { SaveDataService } from '@axe/application/file/save-data.service';
import type { ScenarioProblem } from '@axe/application/scenario-share/scenario-door.service';
import { readScenarioFile, scenarioFileNameOf } from '@axe/application/scenario-share/scenario-file';
import type { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { fetchFile, FetchFileError } from '@axe/core/util/fetch-file';
import {
  SCENARIO_ABOUT_ENTRY,
  type ScenarioAbout,
  writeScenarioAbout,
} from '@axe/domain/scenario-share/scenario-about';
import {
  buildScenarioLink,
  isReleaseFile,
  MAX_SCENARIO_BYTES,
  scenarioUrlOf,
} from '@axe/domain/scenario-share/scenario-link';
import { chatWithoutPeople, roomWithoutPeople, settingsWithoutPeople } from '@axe/domain/scenario-share/without-people';

/** What trying out a place a scenario was put in came to: the link to hand round, or why it cannot be read there. */
export type ScenarioPlaced = { readonly link: string } | { readonly problem: ScenarioProblem };

/**
 * Writes the room out as a scenario for others to start on: as it is saved, with what is said of it beside it and
 * nothing left of the people in it; and makes the link that starts it from where its file was put.
 */
@Injectable({ providedIn: 'root' })
export class ScenarioExportService {
  private readonly saves = inject(SaveDataService);
  private readonly archiver = inject(FileArchiver);
  private readonly audioStorage = inject(AudioStorage);

  /** The music and sounds held here in full, which go along only on asking, as they may be somebody else's. */
  sounds(): AudioFile[] {
    return this.audioStorage.audios.filter((audio) => !audio.isHidden && audio.blob !== null);
  }

  /** The zip of the scenario. It may turn out larger than is taken ({@link MAX_SCENARIO_BYTES}). */
  async pack(about: ScenarioAbout, sounds: readonly AudioFile[]): Promise<Blob> {
    const files = await this.saves.scenarioFilesAsync(
      { room: roomWithoutPeople, chat: chatWithoutPeople, settings: settingsWithoutPeople },
      sounds
    );
    if (about.cover && !files.some((file) => file.name.startsWith(`${about.cover}.`))) {
      const wanted = { images: new Set([about.cover]), audios: new Set<string>() };
      files.push(...this.saves.buildAssetFiles(wanted).filter((file) => file.name.startsWith(`${about.cover}.`)));
    }
    files.push(new File([writeScenarioAbout(about)], SCENARIO_ABOUT_ENTRY, { type: 'application/json' }));
    return this.archiver.createZipBlobAsync(files);
  }

  /**
   * Tries to read a scenario from where it was put, as the page of anyone who opens its link would, and answers the
   * link to hand round where it can.
   */
  async linkTo(written: string, pageUrl: string): Promise<ScenarioPlaced> {
    const url = scenarioUrlOf(written);
    if (url === null) return { problem: 'unusable' };
    if (isReleaseFile(url)) return { problem: 'release' };
    try {
      const blob = await fetchFile(url, { maxBytes: MAX_SCENARIO_BYTES });
      if (!(await readScenarioFile(blob, scenarioFileNameOf(url)))) return { problem: 'noScenario' };
      return { link: buildScenarioLink(pageUrl, { url, size: blob.size }) };
    } catch (reason) {
      return { problem: reason instanceof FetchFileError ? reason.problem : 'unread' };
    }
  }
}
