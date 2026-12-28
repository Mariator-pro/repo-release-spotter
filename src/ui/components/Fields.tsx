import { Checkbox, Label, ListBox, Radio, Select, TextField, Input, Button } from '@heroui/react';
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { usePrefs } from '../usePrefs.ts';
import { EyeIcon, EyeOffIcon } from './icons.tsx';

export function Check(props: { isSelected: boolean; isDisabled?: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  const { children, ...rest } = props;
  return (
    <Checkbox variant="secondary" {...rest} className="py-1">
      <Checkbox.Content>
        <Checkbox.Control>
          <Checkbox.Indicator />
        </Checkbox.Control>
        <span className="min-w-0 text-sm font-normal">{children}</span>
      </Checkbox.Content>
    </Checkbox>
  );
}

export function Choice({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Radio value={value}>
      <Radio.Content>
        <Radio.Control>
          <Radio.Indicator />
        </Radio.Control>
        <Label className="text-sm font-normal">{children}</Label>
      </Radio.Content>
    </Radio>
  );
}

export function Pick(props: { label: string; showLabel?: boolean; value: string; options: { id: string; name: string }[]; onChange: (id: string) => void; className?: string }) {
  const { label, showLabel, value, options, onChange, className } = props;
  return (
    <Select
      variant="secondary"
      {...(showLabel ? {} : { 'aria-label': label })}
      className={className ?? 'w-80 max-w-full'}
      selectedKey={value}
      onSelectionChange={(k) => k !== null && onChange(String(k))}
    >
      {showLabel && <Label>{label}</Label>}
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className="field-list">
        <ListBox>
          {options.map((o) => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.name}>
              {o.name}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

// A password with a button that shows it.
export function PasswordField(props: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean; hint?: string }) {
  const { t } = usePrefs();
  const [shown, setShown] = useState(false);
  const { label, hint, autoComplete, autoFocus, ...field } = props;
  return (
    <div className="flex flex-col gap-1">
      <TextField {...field} type={shown ? 'text' : 'password'} autoComplete={autoComplete} autoFocus={autoFocus ?? false}>
        <Label>{label}</Label>
        <div className="relative">
          <Input variant="secondary" className="w-full pr-11" />
          <Button isIconOnly size="sm" variant="ghost" className="absolute top-1/2 right-1 -translate-y-1/2 text-muted" aria-label={shown ? t.hidePassword : t.showPassword} onPress={() => setShown(!shown)}>
            {shown ? <EyeOffIcon /> : <EyeIcon />}
          </Button>
        </div>
      </TextField>
      {hint && <p className="m-0 text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

export const ErrorLine = ({ children }: { children?: ReactNode }) => (
  <div role="alert" className="empty:hidden">
    {children ? <p className="m-0 text-[13px] text-danger">{children}</p> : null}
  </div>
);

// A button that a field or question took the place of: with `focused` it takes the focus when it comes back. autoFocus is
// too late for that after Enter in a form, the dialog around it would focus its close button first.
export function ReturnButton({ focused, ...props }: { focused: boolean } & ComponentProps<typeof Button>) {
  const ref = useRef<HTMLButtonElement>(null);
  const first = useRef(focused);
  useLayoutEffect(() => {
    if (first.current) ref.current?.focus();
  }, []);
  return <Button {...props} ref={ref} />;
}
