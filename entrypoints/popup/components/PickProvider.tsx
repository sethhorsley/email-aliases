import { PROVIDERS, type Provider } from '@/lib/providers';
import { Header } from './Header';

export function PickProvider({
  exclude,
  onBack,
  onPick,
}: {
  exclude: Provider[];
  onBack?: () => void;
  onPick: (p: Provider) => void;
}) {
  const options = PROVIDERS.filter((p) => !exclude.includes(p));
  return (
    <main className="page">
      <Header title="Add a provider" onBack={onBack} />
      <p>Which provider do you want to add?</p>
      <div className="stack">
        {options.map((p) => (
          <button key={p.id} onClick={() => onPick(p)} disabled={!p.createClient}>
            {p.name}
            {!p.createClient && <small> (coming soon)</small>}
          </button>
        ))}
      </div>
    </main>
  );
}
