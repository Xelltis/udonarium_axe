import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

/** The entry of a zip that holds a campaign's book, beside the rooms it keeps. */
export const CAMPAIGN_ENTRY = 'campaign.json';

/** What the entry says it is, so that a file of something else that goes by its name is never read as one. */
export const CAMPAIGN_MARKER = 'udonarium-axe-campaign';

/** What a zip holds as a campaign's book, as it is written there; undefined for any other zip. */
export async function campaignWrittenIn(entries: readonly ZipEntry[]): Promise<unknown> {
  for (const { name, blob } of entries) {
    if (name !== CAMPAIGN_ENTRY && !name.endsWith(`/${CAMPAIGN_ENTRY}`)) continue;
    try {
      const held = JSON.parse(await blob.text()) as { kind?: unknown; book?: unknown } | null;
      if (held?.kind === CAMPAIGN_MARKER) return held.book ?? {};
    } catch {
      continue;
    }
  }
  return undefined;
}

export async function isCampaignArchive(entries: readonly ZipEntry[]): Promise<boolean> {
  return (await campaignWrittenIn(entries)) !== undefined;
}
