import type { Provider } from '@/lib/providers';
import type { Alias } from '@/lib/types';

export type Connected = { provider: Provider; token: string };
export type ProviderAlias = Alias & { provider: Provider };
