import { useSyncExternalStore } from 'react';

// Below this width (Tailwind's md, 768 px) the page gets its own layout for phones. index.css uses the same width.
const query = matchMedia('(width < 48rem)');
const subscribe = (changed: () => void) => {
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

export const useNarrow = () => useSyncExternalStore(subscribe, () => query.matches);
