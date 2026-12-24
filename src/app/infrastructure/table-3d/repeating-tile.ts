import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type Texture } from 'three/webgpu';

/**
 * A tile of white as opaque as the alpha given, to repeat, read between its pixels and from smaller copies of itself
 * far off.
 */
export function repeatingTile(alpha: Uint8ClampedArray, size: number): Texture {
  const data = new Uint8Array(alpha.length * 4);
  for (let i = 0; i < alpha.length; i++) data.fill(alpha[i], i * 4, i * 4 + 4);
  const tile = new DataTexture(data, size, size);
  tile.wrapS = RepeatWrapping;
  tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
