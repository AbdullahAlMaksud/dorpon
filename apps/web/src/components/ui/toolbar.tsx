'use client';

import * as Toolbar from '@radix-ui/react-toolbar';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactElement, ReactNode } from 'react';

export function ReaderToolbar({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delayDuration={300}>
      <Toolbar.Root aria-label="পড়ার সরঞ্জাম" className="reader-tools">{children}</Toolbar.Root>
    </Tooltip.Provider>
  );
}

export function ToolbarItem({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <Toolbar.Button asChild aria-label={label}>{children}</Toolbar.Button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="bottom" sideOffset={7} className="z-50 bg-foreground px-3 py-1.5 text-sm text-background shadow-md">
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
