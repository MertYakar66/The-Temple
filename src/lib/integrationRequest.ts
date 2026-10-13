/** Surface service availability separately from successful phone syncing. */
export async function checkIntegration(url: string, header: 'X-Siri-Token' | 'X-Calendar-Token', token: string): Promise<Record<string, unknown> & { text: string }> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { [header]: token }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('The integration service could not be reached. Check your internet connection. If this setup has never worked, the server may not be deployed yet.');
  }
  if (response.status === 404) throw new Error('This integration service has not been deployed yet. Creating a key alone does not connect Siri or your iPhone.');
  if (response.status === 401 || response.status === 403) throw new Error('The service rejected this key. Reload your connection settings and copy the current key into your Shortcut.');
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.text !== 'string') {
    throw new Error(typeof data?.error === 'string' ? data.error : 'The integration service returned an unexpected response. Try again after the server update is released.');
  }
  return data;
}
