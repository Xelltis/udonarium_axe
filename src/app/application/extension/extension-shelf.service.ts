import { inject, Injectable, signal } from '@angular/core';
import { LoggerService } from '@axe/application/logging/logger.service';
import { EXTENSION_DATABASE } from '@axe/core/storage/app-database-names';
import { KeptDocuments } from '@axe/core/storage/kept-documents';
import { readZipEntries } from '@axe/core/storage/zip-archive';
import { fetchFile, FetchFileError, type FetchFileProblem } from '@axe/core/util/fetch-file';
import { unpackedSizeOf } from '@axe/core/util/zip-size';
import type { ExtensionFile } from '@axe/domain/extension/extension-frame';
import {
  EXTENSION_MANIFEST_ENTRY,
  type ExtensionManifest,
  isExtensionPath,
  type ManifestProblem,
  MAX_EXTENSION_BYTES,
  readExtensionManifest,
} from '@axe/domain/extension/extension-manifest';
import { isReleaseFile, scenarioUrlOf } from '@axe/domain/scenario-share/scenario-link';

/** An extension put on this browser's shelf, with what its reader lets it do. */
export interface HeldExtension {
  readonly id: string;
  readonly manifest: ExtensionManifest;
  /** Where it was fetched from; empty for one read from a file. */
  readonly url: string;
  readonly files: Readonly<Record<string, ExtensionFile>>;
  /** The tools it is let call, of those it asks for. */
  readonly granted: readonly string[];
  /** The sites it is let reach, of those it names. */
  readonly hosts: readonly string[];
  readonly addedAt: number;
}

export type ExtensionProblem = FetchFileProblem | ManifestProblem | 'unusable' | 'release' | 'unread' | 'noRoom';

const WORDS = /\.(?:html?|css|m?js|json|txt|md|csv|svg|xml)$/i;
const TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  woff2: 'font/woff2',
  woff: 'font/woff',
};

/**
 * The extensions of this reader, kept in this browser and nowhere else: brought from where their writer put them, and
 * opened from here from then on, as they were when they were let in. One that was changed since is brought again only when
 * its reader says so.
 */
@Injectable({ providedIn: 'root' })
export class ExtensionShelfService {
  private readonly logger = inject(LoggerService);
  private readonly store = new KeptDocuments<HeldExtension>(EXTENSION_DATABASE, 'Extensions');
  private readonly held = signal<readonly HeldExtension[]>([]);
  readonly extensions = this.held.asReadonly();
  readonly whenRead = this.read();

  /** Brings an extension from where it lies, to be looked over before it is put on the shelf; nothing of it runs. */
  async bring(written: string): Promise<HeldExtension | ExtensionProblem> {
    const url = scenarioUrlOf(written);
    if (url === null) return 'unusable';
    if (isReleaseFile(url)) return 'release';
    try {
      return await this.open(await fetchFile(url, { maxBytes: MAX_EXTENSION_BYTES }), url);
    } catch (reason) {
      return reason instanceof FetchFileError ? reason.problem : 'unread';
    }
  }

  /** Reads an extension out of its zip, letting it do nothing yet. */
  async open(zip: Blob, url = ''): Promise<HeldExtension | ExtensionProblem> {
    if (zip.size > MAX_EXTENSION_BYTES) return 'tooLarge';
    const files: Record<string, ExtensionFile> = {};
    try {
      const size = await unpackedSizeOf(zip);
      if (size === null) return 'unread';
      if (size > MAX_EXTENSION_BYTES) return 'tooLarge';
      for (const { name, blob } of await readZipEntries(zip)) {
        if (isExtensionPath(name)) files[name] = await fileOf(name, blob);
      }
    } catch {
      return 'unread';
    }
    const said = files[EXTENSION_MANIFEST_ENTRY];
    const manifest = readExtensionManifest(said && 'words' in said ? parsed(said.words) : null);
    if (typeof manifest === 'string') return manifest;
    if (!files[manifest.entry]) return 'noEntry';
    return { id: manifest.id, manifest, url, files, granted: [], hosts: [], addedAt: Date.now() };
  }

  /** Puts an extension on the shelf, in the place of the one of the same id. False where there is no room for it. */
  async keep(extension: HeldExtension): Promise<boolean> {
    if (!(await this.store.put(extension))) return false;
    this.held.update((held) => [...held.filter(({ id }) => id !== extension.id), extension]);
    return true;
  }

  async grant(id: string, granted: readonly string[], hosts: readonly string[]): Promise<void> {
    const extension = this.held().find((one) => one.id === id);
    if (extension) await this.keep({ ...extension, granted, hosts });
  }

  async remove(id: string): Promise<void> {
    this.held.update((held) => held.filter((one) => one.id !== id));
    await this.store.remove(id);
  }

  private async read(): Promise<void> {
    try {
      this.held.set([...((await this.store.list()) ?? [])].sort((a, b) => a.addedAt - b.addedAt));
    } catch (reason) {
      this.logger.warn('拡張機能を読めませんでした', reason);
    }
  }
}

async function fileOf(path: string, blob: Blob): Promise<ExtensionFile> {
  if (WORDS.test(path) && !/\.svg$/i.test(path)) return { words: await blob.text() };
  const type = TYPES[/\.(\w+)$/.exec(path)?.[1]?.toLowerCase() ?? ''] ?? 'application/octet-stream';
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return { address: `data:${type};base64,${btoa(binary)}` };
}

function parsed(words: string): unknown {
  try {
    return JSON.parse(words);
  } catch {
    return null;
  }
}
