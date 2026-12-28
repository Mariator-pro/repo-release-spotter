import { Modal } from '@heroui/react';
import type { ReactNode } from 'react';
import { usePrefs } from '../usePrefs.ts';

// The frame of every dialog: title, content that scrolls, buttons. `keep` is for one whose content would be lost: a click
// beside it does nothing.
export function Dialog(props: { title: ReactNode; size?: 'md' | 'lg' | 'cover'; className?: string; keep?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { t } = usePrefs();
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
