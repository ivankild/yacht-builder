import { describe, expect, it } from 'vitest';
import { paneColumns } from './scene';

describe('panes', () => {
  it('fill the view without a gap and follow its shape', () => {
    expect([1, 2, 3, 4].map((n) => paneColumns(n, 1100, 620))).toEqual([1, 2, 3, 2]);
    expect(paneColumns(4, 1600, 420)).toBe(4);
    expect(paneColumns(2, 390, 900)).toBe(1);
    for (const w of [300, 700, 1500]) for (const n of [1, 2, 3, 4]) expect(n % paneColumns(n, w, 500)).toBe(0);
  });
});
