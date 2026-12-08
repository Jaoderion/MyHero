/**
 * Over-the-air update helpers (Expo Updates).
 *
 * These only do anything in an installed build that was produced with
 * expo-updates configured (EAS Build with a channel). In Expo Go / plain dev
 * they report as disabled, so the UI can explain that instead of failing.
 */
import * as Updates from 'expo-updates';

function safeIsEnabled() {
  try {
    return !!Updates && Updates.isEnabled === true;
  } catch {
    return false;
  }
}

/**
 * Checks for a new OTA bundle and downloads it if one exists.
 * Returns { status, message } where status is one of:
 *   disabled | current | ready | error
 */
export async function checkAndApplyUpdate() {
  if (!safeIsEnabled()) {
    return {
      status: 'disabled',
      message:
        'Updates work only in an installed build, not in Expo Go or a dev server.',
    };
  }

  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      return { status: 'current', message: 'You are on the latest version.' };
    }

    await Updates.fetchUpdateAsync();
    return {
      status: 'ready',
      message: 'Update downloaded. Restart the app to apply it.',
    };
  } catch {
    return {
      status: 'error',
      message: 'Could not check for updates. Please try again later.',
    };
  }
}

export async function applyUpdateAndReload() {
  try {
    await Updates.reloadAsync();
  } catch {
    // Ignore; the update will apply on the next cold start.
  }
}
