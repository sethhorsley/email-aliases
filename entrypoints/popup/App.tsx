import { useEffect, useState } from 'react';
import { PROVIDERS, type Provider } from '@/lib/providers';
import { Home } from './components/Home';
import { PickProvider } from './components/PickProvider';
import { ProviderSettings } from './components/ProviderSettings';
import { Settings } from './components/Settings';
import type { Connected } from './types';

type View = { name: 'home' } | { name: 'settings' } | { name: 'pick' } | { name: 'key'; provider: Provider };

export default function App() {
  const [connected, setConnected] = useState<Connected[] | undefined>();
  const [view, setView] = useState<View>({ name: 'home' });

  useEffect(() => {
    const load = async () => {
      const tokens = await Promise.all(PROVIDERS.map((p) => p.token.getValue()));
      setConnected(PROVIDERS.flatMap((provider, i) => (tokens[i] ? [{ provider, token: tokens[i] }] : [])));
    };
    load();
    const unwatch = PROVIDERS.map((p) => p.token.watch(load));
    return () => unwatch.forEach((u) => u());
  }, []);

  if (!connected) return null;
  const home = () => setView({ name: 'home' });

  if (view.name === 'key') {
    const savedToken = connected.find((c) => c.provider === view.provider)?.token;
    const back = () => setView(savedToken ? { name: 'settings' } : { name: 'pick' });
    return (
      <ProviderSettings
        provider={view.provider}
        savedToken={savedToken}
        onBack={back}
        onSaved={savedToken ? back : home}
        onRemoved={() => setView({ name: 'settings' })}
      />
    );
  }
  if (view.name === 'pick' || connected.length === 0) {
    return (
      <PickProvider
        exclude={connected.map((c) => c.provider)}
        onBack={connected.length ? () => setView({ name: 'settings' }) : undefined}
        onPick={(provider) => setView({ name: 'key', provider })}
      />
    );
  }
  if (view.name === 'settings') {
    return (
      <Settings
        connected={connected}
        onBack={home}
        onAdd={() => setView({ name: 'pick' })}
        onEdit={(provider) => setView({ name: 'key', provider })}
      />
    );
  }
  return <Home connected={connected} onSettings={() => setView({ name: 'settings' })} />;
}
