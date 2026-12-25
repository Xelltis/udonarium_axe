import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { writtenAfresh } from '@axe/infrastructure/three-kit/written-afresh';
import { DynamicDrawUsage, InstancedBufferAttribute } from 'three/webgpu';

describe('writtenAfresh()', () => {
  it('hands the buffer back marked as anything but one sent with every frame', () => {
    const buffer = new InstancedBufferAttribute(new Float32Array(8), 4);

    expect(writtenAfresh(buffer)).toBe(buffer);
    expect(buffer.usage).not.toBe(DynamicDrawUsage);
  });

  it('is the only way a buffer of the scene is marked, so none is sent whole with every frame', () => {
    const folder = join(process.cwd(), 'src/app/infrastructure');
    const marking = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .filter((file) => /setUsage\(|DynamicDrawUsage\s*[,)]/.test(readFileSync(join(folder, file), 'utf8')));

    expect(marking).toEqual([join('three-kit', 'written-afresh.ts')]);
  });
});
