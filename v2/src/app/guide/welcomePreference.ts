export const welcomePreferenceKey = 'nexo-v2:welcome-seen';

type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function shouldShowWelcome(storage: () => PreferenceStorage): boolean {
  try {
    return storage().getItem(welcomePreferenceKey) !== '1';
  } catch {
    return false;
  }
}

export function markWelcomeSeen(storage: () => PreferenceStorage): void {
  try {
    storage().setItem(welcomePreferenceKey, '1');
  } catch {
    // Dismissal still works for the current visit when preferences are unavailable.
  }
}
