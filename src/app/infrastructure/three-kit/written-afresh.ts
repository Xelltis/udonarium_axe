import { type BufferAttribute, StreamDrawUsage } from 'three/webgpu';

/**
 * Marks a buffer as one written afresh time and again, as those the particles of an effect are drawn from
 * are: it is sent to the graphics card as it is written, as far as its update ranges say, and not again
 * until it is. Marked as `DynamicDrawUsage` the library would send the whole of it with every frame that
 * draws it, changed or not, empty or not.
 */
export function writtenAfresh<Buffer extends BufferAttribute>(buffer: Buffer): Buffer {
  buffer.setUsage(StreamDrawUsage);
  return buffer;
}
