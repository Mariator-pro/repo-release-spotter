import { Drawer } from '@heroui/react';
import type { ReactNode } from 'react';

// Slides in from the bottom, on phones. `label` names it when it has no visible title.
export function Sheet(props: { label: string; showLabel?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <Drawer.Backdrop isOpen onOpenChange={(open) => !open && props.onClose()}>
      <Drawer.Content placement="bottom">
        <Drawer.Dialog className="phone-sheet" {...(props.showLabel ? {} : { 'aria-label': props.label })}>
          <Drawer.Handle />
          {props.showLabel && (
            <Drawer.Header>
              <Drawer.Heading>{props.label}</Drawer.Heading>
            </Drawer.Header>
          )}
          <Drawer.Body className="flex flex-col gap-4 py-2 text-foreground">{props.children}</Drawer.Body>
          {props.footer && <Drawer.Footer className="pt-3">{props.footer}</Drawer.Footer>}
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  );
}
