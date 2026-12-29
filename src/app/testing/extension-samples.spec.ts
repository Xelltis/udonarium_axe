import { readdirSync, readFileSync } from 'node:fs';

import { TestBed } from '@angular/core/testing';
import { ExtensionShelfService, type HeldExtension } from '@axe/application/extension/extension-shelf.service';
import { toolsAskedFor } from '@axe/features/extensions/extension-runner.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const SAMPLES = 'website/public/extensions';
const names = readdirSync(SAMPLES, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? [one.name] : []));

describe('the sample extensions handed round on the site', () => {
  it.each(names)('%s is packed as it is written, and asks for no tool there is none of', async (name) => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const zip = new Blob([new Uint8Array(readFileSync(`${SAMPLES}/${name}.zip`))]);
    const held = (await TestBed.inject(ExtensionShelfService).open(zip)) as HeldExtension;
    const written = readdirSync(`${SAMPLES}/${name}`).map((file) => [
      file,
      { words: readFileSync(`${SAMPLES}/${name}/${file}`, 'utf-8') },
    ]);
    // Packed again by `node scripts/pack-extension-samples.mjs`.
    expect(held.files).toEqual(Object.fromEntries(written));
    expect(toolsAskedFor(held.manifest.tools)).toHaveLength(held.manifest.tools.length);
    for (const tool of held.manifest.tools)
      expect(held.files['main.js']).toMatchObject({ words: expect.stringContaining(tool) });
  });
});
