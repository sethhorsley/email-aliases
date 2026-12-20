import { useEffect, useState } from 'react';
import { liveCount, PROVIDERS, type Provider } from '@/lib/providers';
import type { Connected } from '../types';
import { Header } from './Header';
import { SettingsIcon } from './icons';

export function Settings({
  connected,
  onBack,
  onAdd,
  onEdit,
}: {
  connected: Connected[];
  onBack: () => void;
  onAdd: () => void;
  onEdit: (p: Provider) => void;
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    for (const { provider, token } of connected) {
      const client = provider.createClient!(token);
      if (client.stats) {
        // The provider's own total; the cache may still be filling.
        client.stats().then(
          (stats) => {
            const total = stats.find((s) => s.label === 'Aliases')?.value;
            if (total !== undefined) setCounts((prev) => ({ ...prev, [provider.id]: total }));
          },
          () => {},
        );
      } else {
        provider.aliases.getValue().then((c) => setCounts((prev) => ({ ...prev, [provider.id]: liveCount(provider, c) })));
      }
    }
  }, [connected]);

  return (
    <main className="page">
      <Header title="Settings" onBack={onBack} />
      <h2>Providers</h2>
      <ul className="settings-list">
        {connected.map(({ provider }) => (
          <li key={provider.id} className="row">
            <span>
              {provider.name}
              {counts[provider.id] !== undefined && (
                <small className="muted"> · {counts[provider.id]!.toLocaleString()} aliases</small>
              )}
            </span>
            <button className="icon-btn" onClick={() => onEdit(provider)} aria-label={`${provider.name} settings`} title="Settings">
              <SettingsIcon />
            </button>
          </li>
        ))}
      </ul>
      {connected.length < PROVIDERS.length && <button onClick={onAdd}>+ Add provider</button>}
    </main>
  );
}
