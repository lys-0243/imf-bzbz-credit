'use client';

import type { ReactNode } from 'react';
import { ConfirmProvider } from './ConfirmDialog';
import { LibellesTableaux } from './LibellesTableaux';
import { ToastProvider } from './Toast';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>
        {children}
        <LibellesTableaux />
      </ConfirmProvider>
    </ToastProvider>
  );
}
