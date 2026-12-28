import { Button, Card } from '@heroui/react';
import { useState } from 'react';
import { errorText, post } from '../api.ts';
import { notifyError } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';
import { Dialog } from './Dialog.tsx';
import { ErrorLine, PasswordField } from './Fields.tsx';

export function AccountCard({ user, onLogOut }: { user: string; onLogOut: (message?: string) => void }) {
  const { t } = usePrefs();
  const [changing, setChanging] = useState(false);
  return (
    <Card>
      <Card.Header>
        <Card.Title>{t.account}</Card.Title>
        <Card.Description>
          {t.loggedInAs(
            <b key="user" className="font-semibold">
              {user}
            </b>,
          )}
        </Card.Description>
      </Card.Header>
      <Card.Footer className="flex flex-wrap gap-2">
        <Button variant="outline" onPress={() => setChanging(true)}>
          {t.changePassword}
        </Button>
        <Button
          variant="outline"
          onPress={() =>
            void post('/api/logout').then(
              () => onLogOut(),
              (e: unknown) => notifyError(errorText(t, e)),
            )
          }
        >
          {t.logOut}
        </Button>
      </Card.Footer>
      {changing && <ChangePassword onChanged={() => onLogOut(t.passwordChanged)} onClose={() => setChanging(false)} />}
    </Card>
  );
}

function ChangePassword({ onChanged, onClose }: { onChanged: () => void; onClose: () => void }) {
  const { t } = usePrefs();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!current) return setError(t.passwordMissing);
    if ([...next].length < 15) return setError(t.errors.passwordLength);
    if (next !== again) return setError(t.passwordDiffers);
    setBusy(true);
    try {
      await post('/api/password', { current, next });
      onChanged();
    } catch (e) {
      setError(errorText(t, e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t.changePassword}
      keep
      onClose={onClose}
      footer={
        <>
          <Button variant="tertiary" onPress={onClose}>
            {t.cancel}
          </Button>
          <Button type="submit" form="change-password" isDisabled={busy}>
            {t.changePassword}
          </Button>
        </>
      }
    >
      <form
        id="change-password"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <PasswordField label={t.currentPassword} value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
        <PasswordField label={t.newPassword} value={next} onChange={setNext} autoComplete="new-password" hint={t.passwordHint} />
        <PasswordField label={t.repeatPassword} value={again} onChange={setAgain} autoComplete="new-password" />
        <ErrorLine>{error}</ErrorLine>
        <p className="m-0 text-[13px] text-muted">{t.passwordNote}</p>
      </form>
    </Dialog>
  );
}
