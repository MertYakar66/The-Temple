import { getFirebaseErrorCode } from './authErrors';

/** Keep deployment, sign-in and network failures distinct from invalid input. */
export function getIntegrationErrorMessage(error: unknown): string {
  const code = getFirebaseErrorCode(error)?.replace(/^firestore\//, '');
  switch (code) {
    case 'permission-denied':
      return 'Firebase blocked the private connection. The app’s integration permissions need to be updated. Your timezone is not the cause.';
    case 'unauthenticated':
      return 'Your sign-in has expired. Sign in again, then retry the connection.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'The connection service could not be reached. Check your internet connection and try again.';
    case 'aborted':
      return 'The connection changed in another tab. Reload this page before trying again.';
    default:
      return 'The private connection could not be saved. Please try again.';
  }
}

export function normalizeIntegrationTimezone(value: string): string {
  const timezone = value.trim();
  if (!timezone) throw new Error('Enter a timezone such as Europe/Istanbul.');
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(); }
  catch { throw new Error('Enter a valid timezone such as Europe/Istanbul.'); }
  return timezone;
}
