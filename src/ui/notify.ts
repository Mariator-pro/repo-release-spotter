import { toast } from '@heroui/react';

// Short messages after an action, as toasts that close by themselves; pointing at one pauses its time.
export const notifyDone = (title: string) => void toast(title, { variant: 'success', timeout: 4000 });
export const notifyError = (title: string) => void toast(title, { variant: 'danger', timeout: 8000 });

export function notifyUndo(title: string, undo: string, onUndo: () => void): void {
  const key = toast(title, {
    variant: 'success',
    timeout: 8000,
    actionProps: {
      children: undo,
      variant: 'tertiary',
      onPress: () => {
        toast.close(key);
        onUndo();
      },
    },
  });
}
