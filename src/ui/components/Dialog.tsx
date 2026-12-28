import { Button, Modal } from '@heroui/react';
import type { ReactNode } from 'react';
import { useNarrow } from '../useNarrow.ts';
import { usePrefs } from '../usePrefs.ts';
import { ChevronIcon } from './icons.tsx';

// The frame of every dialog: title, content that scrolls, buttons. `keep` is for one whose content would be lost: a click
// beside it does nothing. With `page` it fills the screen of a phone, with a way back and `action` at the top.
export function Dialog(props: { title: ReactNode; size?: 'md' | 'lg' | 'cover'; className?: string; keep?: boolean; page?: boolean; action?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { t } = usePrefs();
  const narrow = useNarrow();
  if (props.page && narrow) {
    return (
      <Modal.Backdrop isOpen isDismissable={false} onOpenChange={(open) => !open && props.onClose()}>
        <Modal.Container size="full" scroll="inside">
          <Modal.Dialog className="phone-page">
            <Modal.Header className="flex-row items-center gap-1">
              <Button isIconOnly variant="ghost" aria-label={t.back} onPress={props.onClose}>
                <ChevronIcon size={22} className="rotate-90" />
              </Button>
              <Modal.Heading className="min-w-0 flex-1 truncate text-lg font-semibold">{props.title}</Modal.Heading>
              {props.action}
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-5 text-foreground">{props.children}</Modal.Body>
            {props.footer && <Modal.Footer>{props.footer}</Modal.Footer>}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    );
  }
  return (
    <Modal.Backdrop isOpen isDismissable={!props.keep} onOpenChange={(open) => !open && props.onClose()}>
      <Modal.Container size={props.size ?? 'md'} scroll="inside">
        <Modal.Dialog className={props.className ?? (props.size === 'lg' ? 'sm:max-w-[640px]' : '')}>
          <Modal.CloseTrigger aria-label={t.close} />
          <Modal.Header>
            <Modal.Heading className="pr-8">{props.title}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-5 text-foreground">{props.children}</Modal.Body>
          {props.footer && <Modal.Footer>{props.footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
