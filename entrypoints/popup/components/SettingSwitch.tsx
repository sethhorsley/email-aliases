import { useEffect, useState } from 'react';
import type { Provider } from '@/lib/providers';

/** An on/off setting, saved as soon as it's changed. */
export function SettingSwitch({ setting, title, hint }: { setting: Provider['addRandom']; title: string; hint: string }) {
  const [on, setOn] = useState<boolean>();

  useEffect(() => {
    setting.getValue().then(setOn);
  }, [setting]);

  if (on === undefined) return null; // not loaded yet
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked);
          setting.setValue(e.target.checked);
        }}
      />
      <span className="switch-text">
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
    </label>
  );
}
