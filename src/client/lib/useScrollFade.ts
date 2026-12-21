import { useEffect, useRef } from 'react';

/**
 * Marks a scrolling row with `fade-start` / `fade-end` while there is more to see on that side,
 * so a soft fade (see .scroll-fade in styles.css) tells people the row scrolls.
 */
export function useScrollFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      el.classList.toggle('fade-start', el.scrollLeft > 2);
      el.classList.toggle('fade-end', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    const resize = new ResizeObserver(check);
    resize.observe(el);
    const changes = new MutationObserver(check);
    changes.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener('scroll', check);
      resize.disconnect();
      changes.disconnect();
    };
  }, []);
  return ref;
}
