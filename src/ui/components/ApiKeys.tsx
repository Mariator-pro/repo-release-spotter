import { Button, Card, Chip, Input, Label, RadioGroup, TextField } from '@heroui/react';
import { useCallback, useEffect, useState } from 'react';
import type { ApiKeyView } from '../../server/api.ts';
import { errorText, get, post, remove } from '../api.ts';
import { date, dateTime, useNow } from '../dates.ts';
import { notifyError } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';
import { Confirm } from './Confirm.tsx';
import { Dialog } from './Dialog.tsx';
import { Choice, ErrorLine, Pick } from './Fields.tsx';

const DAYS = [365, 90, 30, null] as const;

export function ApiKeysCard() {
  const { t } = usePrefs();
  const now = useNow();
  const [keys, setKeys] = useState<ApiKeyView[]>([]);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<ApiKeyView | 'all'>();
  const fail = useCallback((e: unknown) => notifyError(errorText(t, e)), [t]);
  const load = useCallback(() => get<ApiKeyView[]>('/api/keys').then(setKeys, fail), [fail]);
  useEffect(() => void load(), [load]);
  return (
    <Card>
      <Card.Header>
        <Card.Title>{t.apiKeys}</Card.Title>
        <Card.Description>{t.apiKeysText}</Card.Description>
      </Card.Header>
      {keys.length > 0 && (
        <Card.Content>
          <ul className="m-0 list-none divide-y divide-separator rounded-2xl border border-border p-0">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    <span className="break-all">{k.name}</span>
                    <Chip size="sm" variant="secondary">
                      {k.write ? t.readWrite : t.read}
                    </Chip>
                  </span>
                  <span className="text-[13px] text-muted">
                    {k.expiresAt ? (Date.parse(k.expiresAt) > now ? t.validUntil : t.expired)(date(k.expiresAt, t.locale)) : t.neverExpires}, {t.lastUsed(k.usedAt && dateTime(k.usedAt, t.locale))}
                  </span>
                </span>
                <Button size="sm" variant="danger-soft" aria-label={t.deleteKeyOf(k.name)} onPress={() => setDeleting(k)}>
                  {t.delete}
                </Button>
              </li>
            ))}
          </ul>
        </Card.Content>
      )}
      <Card.Footer className="flex flex-wrap gap-2">
        <Button variant="outline" onPress={() => setCreating(true)}>
          {t.createKey}
        </Button>
        {keys.length > 1 && (
          <Button variant="danger-soft" onPress={() => setDeleting('all')}>
            {t.deleteAll}
          </Button>
        )}
      </Card.Footer>
      {creating && <CreateKey onCreated={() => void load()} onClose={() => setCreating(false)} />}
      {deleting && (
        <Confirm
          title={deleting === 'all' ? t.deleteAllKeys : t.deleteKey}
          text={deleting === 'all' ? t.deleteAllKeysText : t.deleteKeyText(deleting.name)}
          confirm={deleting === 'all' ? t.deleteAll : t.delete}
          onConfirm={() => void remove(deleting === 'all' ? '/api/keys' : `/api/keys/${deleting.id}`).then(load, fail)}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </Card>
  );
}

function CreateKey({ onCreated, onClose }: { onCreated: () => void; onClose: () => void }) {
  const { t } = usePrefs();
  const [name, setName] = useState('');
  const [write, setWrite] = useState(false);
  const [days, setDays] = useState<number | null>(null);
  const [key, setKey] = useState<string>();
  const [error, setError] = useState<string>();
  const [copy, setCopy] = useState(t.copy);
  const create = async () => {
    try {
      setKey((await post<{ key: string }>('/api/keys', { name, write, days })).key);
      onCreated();
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  if (key) {
    return (
      <Dialog title={t.keyTitle(name.trim())} keep onClose={onClose} footer={<Button onPress={onClose}>{t.done}</Button>}>
        <p className="m-0 rounded-xl bg-warning-soft px-3.5 py-2.5 text-sm text-warning-soft-foreground">{t.keyOnce}</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 rounded-xl bg-default px-3 py-2.5 text-[13px] break-all">{key}</code>
          <Button
            variant="outline"
            onPress={() =>
              void navigator.clipboard.writeText(key).then(
                () => setCopy(t.copied),
                () => setCopy(t.copyFailed),
              )
            }
          >
            {copy}
          </Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog
      title={t.createKey}
      keep
      onClose={onClose}
      footer={
        <>
          <Button variant="tertiary" onPress={onClose}>
            {t.cancel}
          </Button>
          <Button type="submit" form="create-key">
            {t.create}
          </Button>
        </>
      }
    >
      <form
        id="create-key"
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <TextField value={name} onChange={setName} autoFocus>
            <Label>{t.keyName}</Label>
            <Input variant="secondary" placeholder={t.keyNameHint} maxLength={50} />
          </TextField>
          <ErrorLine>{error}</ErrorLine>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t.keyRight}</span>
          <RadioGroup variant="secondary" aria-label={t.keyRight} value={write ? 'write' : 'read'} onChange={(v) => setWrite(v === 'write')}>
            <Choice value="read">{t.read}</Choice>
            <Choice value="write">{t.readWrite}</Choice>
          </RadioGroup>
          <p className="m-0 text-[13px] text-muted">{t.keyRightHint}</p>
        </div>
        <Pick showLabel className="w-full" label={t.keyExpires} value={String(days)} options={DAYS.map((d) => ({ id: String(d), name: t.keyDays(d) }))} onChange={(v) => setDays(v === 'null' ? null : Number(v))} />
      </form>
    </Dialog>
  );
}
