import { errorText, patch } from './api.ts';
import { notifyDone, notifyError } from './notify.ts';
import { usePrefs } from './usePrefs.ts';

// Saves a change of the settings and says so.
export function useSaveSettings() {
  const { t } = usePrefs();
  return (change: object) =>
    void patch('/api/settings', change).then(
      () => notifyDone(t.saved),
      (e: unknown) => notifyError(errorText(t, e)),
    );
}
