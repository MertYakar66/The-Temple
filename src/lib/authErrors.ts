/**
 * Maps Firebase Auth error codes to user-friendly messages.
 * Avoids revealing account existence for security.
 */
export function getAuthErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'Invalid email address';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password';
    case 'auth/email-already-in-use':
      return 'Unable to create account. Please try a different email or sign in.';
    case 'auth/weak-password':
      return 'Password is too weak';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please try again later.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed. Please try again.';
    case 'auth/unauthorized-domain':
      return 'Google sign-in is not enabled for this app address. For a local preview, open the same address using localhost instead of 127.0.0.1. If it still fails, the app administrator needs to authorize this domain.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow popups for this site and try again, or open this page in Chrome, Edge, or Safari.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Complete it or close it before trying again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled. Please use another method or contact the app administrator.';
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return 'This browser cannot complete sign-in. Open this page in Chrome, Edge, or Safari and allow site storage.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    case 'auth/requires-recent-login':
      return 'Please sign out and sign in again before retrying.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

/** Extract a Firebase error code from an unknown error */
export function getFirebaseErrorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return typeof err.code === 'string' ? err.code : undefined;
  }
  return undefined;
}
