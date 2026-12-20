import type { ReactNode } from 'react';

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header>
      {onBack && (
        <button className="icon" onClick={onBack} aria-label="Back">
          ←
        </button>
      )}
      <h1>{title}</h1>
      {right}
    </header>
  );
}
