export type Alias = {
  id: string;
  email: string;
  description: string;
  forDomain: string;
  enabled: boolean;
};

export type CreateAliasInput = {
  description?: string;
  forDomain?: string;
  prefix?: string;
};

export type Stat = { label: string; period: string; value: number };
