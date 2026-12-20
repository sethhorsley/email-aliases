import type { ReactNode } from 'react';
import { BackIcon } from './icons';

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="app-header">
      {onBack && (
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <BackIcon />
        </button>
      )}
      <h1>{title}</h1>
      {right}
    </header>
  );
}
