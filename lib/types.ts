export type Alias = {
  id: string;
  email: string;
  description: string;
  forDomain: string;
  enabled: boolean;
  /** Soft-deleted: mail bounces, but the provider still lists it (Fastmail's "deleted" state). */
  deleted?: boolean;
  /** Epoch ms; 0 when unknown (e.g. a cache written before this field existed). */
  createdAt: number;
  /** Epoch ms of the last received/forwarded email; undefined if none yet, null if the provider doesn't report it. */
  lastActivityAt?: number | null;
};

export type CreateAliasInput = {
  description?: string;
  forDomain?: string;
  prefix?: string;
  /** An AliasDomain.value from the provider's domains(); provider default when omitted. */
  domain?: string;
};

/** A domain the user can pick when creating an alias. */
export type AliasDomain = {
  /** Handed back to create() as CreateAliasInput.domain. */
  value: string;
  /** Everything after the prefix, e.g. ".uzfdv@example.com" or "@example.org". */
  suffix: string;
  /** Sub-heading in the dropdown, e.g. "Your domains". */
  group?: string;
};

export type Stat = { label: string; period: string; value: number };
