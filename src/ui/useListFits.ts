import { useCallback, useState } from 'react';

const LIST_MIN = 900; // px the columns of the list need

// Whether the list has room, which also depends on the sidebar: put the ref on an element as wide as the page's content.
export function useListFits() {
  const [fits, setFits] = useState(true);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const measure = () => setFits(el.clientWidth >= LIST_MIN);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, fits] as const;
}
