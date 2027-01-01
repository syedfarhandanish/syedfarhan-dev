'use client';

import { Ridges } from '@/components/sky/Sky';
import { useTheme } from './ThemeProvider';

/** A small window onto the sky: flip it and the sun sets while the moon rises. */
export default function SkyToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button type="button" role="switch" aria-checked={theme === 'dark'} aria-label="Night mode" title={theme === 'dark' ? 'Bring the sunrise' : 'Bring the moonrise'} onClick={toggle} className="sky-toggle">
      <span className="sky-toggle-day" />
      <span className="sky-toggle-wheel">
        <i className="sky-toggle-sun" />
        <i className="sky-toggle-moon" />
      </span>
      <Ridges className="sky-toggle-ridges" />
    </button>
  );
}
