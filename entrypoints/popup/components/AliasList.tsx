import { useState } from 'react';
import type { ProviderAlias } from '../types';
import { CopyIcon, EditIcon } from './icons';

export const keyOf = (a: ProviderAlias) => `${a.provider.id}:${a.id}`;

// One shared formatter: toLocaleDateString() builds a new one per call, which adds up over a list.
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// Only rows near the visible ones are drawn, so every row has the same height (also set on .alias-row in style.css).
const ROW_HEIGHT = 52;
// 11 fill the 560px popup; a phone screen can be taller.
const VISIBLE_ROWS = Math.max(11, Math.ceil(screen.height / ROW_HEIGHT));
const EXTRA_ROWS = 8; // above and below, for fast scrolling and tabbing

export function AliasList({
  aliases,
  hidden,
  empty,
  onCopy,
  onOpen,
}: {
  aliases: ProviderAlias[];
  hidden: boolean;
  /** Shown when there are no rows. */
  empty: string;
  onCopy: (email: string) => void;
  onOpen: (alias: ProviderAlias) => void;
}) {
  const [topRow, setTopRow] = useState(0);
  // The list may have just become shorter than where it was scrolled to.
  const top = Math.min(topRow, Math.max(0, aliases.length - VISIBLE_ROWS));
  const start = Math.max(0, top - EXTRA_ROWS);
  const end = Math.min(aliases.length, top + VISIBLE_ROWS + EXTRA_ROWS);

  return (
    <ul
      className="alias-list"
      hidden={hidden}
      onScroll={(e) => setTopRow(Math.floor(e.currentTarget.scrollTop / ROW_HEIGHT))}
    >
      {empty && aliases.length === 0 && <li className="empty">{empty}</li>}
      {start > 0 && <li aria-hidden style={{ height: start * ROW_HEIGHT }} />}
      {aliases.slice(start, end).map((a, i) => (
        <li
          key={keyOf(a)}
          className={a.enabled ? 'alias-row' : 'alias-row is-disabled'}
          aria-setsize={aliases.length}
          aria-posinset={start + i + 1}
        >
          <div className="alias-line">
            {/* Left: copy. Right: View button and date. */}
            <button className="alias" onClick={() => onCopy(a.email)} aria-label={`Copy ${a.email}`} title="Click to copy">
              <span className="alias-main">
                <span className="alias-email">
                  <img className="provider-icon" src={a.provider.icon} alt={a.provider.name} title={a.provider.name} />
                  <span className="truncate">{a.email}</span>
                  <CopyIcon />
                </span>
                <span className="alias-meta truncate">{a.description || a.forDomain || 'No description'}</span>
              </span>
            </button>
            <button className="alias-open" onClick={() => onOpen(a)} aria-label={`View ${a.email}`} title="View and edit">
              <span className="edit-hint">
                <EditIcon />
                View
              </span>
              <span className="alias-side">
                {a.createdAt > 0 && <time dateTime={new Date(a.createdAt).toISOString()}>{shortDate.format(a.createdAt)}</time>}
              </span>
            </button>
          </div>
        </li>
      ))}
      {end < aliases.length && <li aria-hidden style={{ height: (aliases.length - end) * ROW_HEIGHT }} />}
    </ul>
  );
}
