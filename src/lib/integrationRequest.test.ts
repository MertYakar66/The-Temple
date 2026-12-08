import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkIntegration } from './integrationRequest';
afterEach(() => vi.unstubAllGlobals());
describe('integration service checks', () => {
  it('uses a private header and read-only GET, never a snapshot upload', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'Ready', syncedAt: null })));
    vi.stubGlobal('fetch', fetcher);
    expect(await checkIntegration('https://example.test/import', 'X-Calendar-Token', 'private')).toMatchObject({ text: 'Ready', syncedAt: null });
    expect(fetcher).toHaveBeenCalledWith('https://example.test/import', expect.objectContaining({ headers: { 'X-Calendar-Token': 'private' }, cache: 'no-store' }));
    expect(fetcher.mock.calls[0][1]).not.toHaveProperty('body');
    expect(fetcher.mock.calls[0][1]).not.toHaveProperty('method');
  });
  it.each([
    [404, 'not been deployed'], [401, 'rejected this key'], [403, 'rejected this key'],
  ])('explains HTTP %s without interpreting an HTML error as JSON', async (status, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Error</html>', { status })));
    await expect(checkIntegration('https://example.test', 'X-Siri-Token', 'private')).rejects.toThrow(expected);
  });
  it('explains unreachable endpoints and exposes structured server validation errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(checkIntegration('https://example.test', 'X-Siri-Token', 'private')).rejects.toThrow('could not be reached');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Set a valid timezone.' }), { status: 400 })));
    await expect(checkIntegration('https://example.test', 'X-Siri-Token', 'private')).rejects.toThrow('Set a valid timezone.');
  });
});
