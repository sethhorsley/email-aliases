export type Alias = {
  id: string;
  email: string;
  description: string;
  forDomain: string;
  enabled: boolean;
  /** Epoch ms; 0 when unknown (e.g. a cache written before this field existed). */
  createdAt: number;
};

export type CreateAliasInput = {
  description?: string;
  forDomain?: string;
  prefix?: string;
};

export type Stat = { label: string; period: string; value: number };
