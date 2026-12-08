// =============================================================================
// COLLECTION SECTION: the garment pages (weave to worn) on the home page
// =============================================================================
// Ponchos and Kimonos are shown here instead of shop cards. The garment pages'
// code and photos load only when the visitor scrolls near them, so the landing
// intro and the first screen stay as fast as before.

import { lazy, Suspense, useEffect, useRef, useState } from 'react';

const CollectionExperiment = lazy(() =>
  import('@/experiments/collection/CollectionExperiment').then((m) => ({ default: m.CollectionExperiment }))
);

export function CollectionSection() {
  const holderRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || near) return;
    if (!('IntersectionObserver' in window)) {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: '1000px 0px' }
    );
    observer.observe(holder);
    return () => observer.disconnect();
  }, [near]);

  // The placeholder holds the space (dark, like the section) so the page below doesn't jump.
  // (Its stylesheet isn't loaded yet, so the color is set here.)
  const placeholder = <div style={{ minHeight: '100svh', background: '#191714' }} aria-hidden="true" />;
  return (
    <section ref={holderRef} aria-label="Ponchos and Kimonos">
      {near ? (
        <Suspense fallback={placeholder}>
          <CollectionExperiment />
        </Suspense>
      ) : (
        placeholder
      )}
    </section>
  );
}
