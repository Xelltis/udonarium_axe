import { onTestFinished } from 'vitest';

/**
 * Has everything that scrolls measure as holding `holds` px, both ways, in 300 px of room, as nothing is laid out in a
 * test. The sizes are given back as the test ends.
 */
export function measureScrolled(holds: number): void {
  const sizes = [
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(holds),
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(holds),
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300),
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300),
  ];
  onTestFinished(() => {
    for (const size of sizes) size.mockRestore();
  });
}
