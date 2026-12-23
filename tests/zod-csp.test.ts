import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from '../src/lib/zod';

describe('CSP-safe Zod configuration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses the interpreter instead of eval-based compilation', () => {
    expect(z.config().jitless).toBe(true);

    const functionSpy = vi.fn(globalThis.Function);
    vi.stubGlobal('Function', functionSpy);

    const schema = z.object({ name: z.string().min(1) });
    expect(schema.parse({ name: 'Ayesha' })).toEqual({ name: 'Ayesha' });
    expect(functionSpy).not.toHaveBeenCalled();
  });
});
