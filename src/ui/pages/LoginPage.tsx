import { Alert, Button, Card, Input, Label, TextField } from '@heroui/react';
import { useState } from 'react';
import { errorText, post } from '../api.ts';
import { PasswordField } from '../components/Fields.tsx';
import { usePrefs } from '../usePrefs.ts';

export function LoginPage({ message, onLogIn }: { message?: string | undefined; onLogIn: () => void }) {
  const { t } = usePrefs();
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!user.trim() || !password) return setError(t.logInMissing);
    setBusy(true);
    try {
      await post('/api/login', { user, password });
      onLogIn();
    } catch (e) {
      setError(errorText(t, e));
      setPassword('');
      setBusy(false);
    }
  };
  const info = error ? undefined : message;
  return (
    <main className="grid min-h-screen place-items-center p-5">
      <Card className="w-full max-w-[380px] p-7">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <div className="mb-1 flex flex-col items-center gap-3">
            <img src="/favicon.svg" alt="" className="size-[60px]" />
            <h1 className="m-0 text-xl font-semibold">Repo Release Spotter</h1>
          </div>
          {!isSecureContext && !import.meta.env.DEV && (
            <Alert status="warning">
              <Alert.Content>
                <Alert.Description>{t.needsHttps}</Alert.Description>
              </Alert.Content>
            </Alert>
          )}
          <div role="alert" className="empty:hidden">
            {(error ?? info) && (
              <Alert status={error ? 'danger' : 'success'}>
                <Alert.Content>
                  <Alert.Description>{error ?? info}</Alert.Description>
                </Alert.Content>
              </Alert>
            )}
          </div>
          <TextField value={user} onChange={setUser} autoComplete="username" autoFocus>
            <Label>{t.username}</Label>
            <Input variant="secondary" autoCapitalize="none" spellCheck={false} />
          </TextField>
          <PasswordField label={t.password} value={password} onChange={setPassword} autoComplete="current-password" />
          <Button type="submit" fullWidth isDisabled={busy}>
            {t.logIn}
          </Button>
        </form>
      </Card>
    </main>
  );
}
