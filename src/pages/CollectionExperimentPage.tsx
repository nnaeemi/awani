// Unlinked review route for the weave-to-worn experiment. Not in the sitemap,
// marked noindex, and kept out of the main bundle (lazy-loaded in App.tsx).

import { SEOHead } from '@/components/SEO';
import { CollectionExperiment } from '@/experiments/collection/CollectionExperiment';

export default function CollectionExperimentPage() {
  return (
    <>
      <SEOHead
        title="Weave to worn (experiment)"
        description="AWANI collection experiment."
        canonicalUrl="/collection-experiment"
        noIndex
      />
      <CollectionExperiment />
    </>
  );
}
