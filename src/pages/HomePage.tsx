// =============================================================================
// HOME PAGE COMPONENT
// =============================================================================
// Content comes from src/data/json/home.json, bundled with the site, so the
// page renders immediately with no network request.

import React from 'react';
import { Footer } from '@/components/Layout';
import { ContentRenderer } from '@/components/ContentRenderer';
import { SEOHead } from '@/components/SEO';
import { FloatingShoppingBagIcon } from '@/components/ShoppingBag';
import { useAnalytics } from '@/hooks/useAnalytics';
import { seoData } from '@/data/seoData';
import { footerLinks, socialLinks } from '@/data/homeContent';
import homeJson from '@/data/json/home.json';
import {
  addComponentOrder,
  deserializePageData,
  sortComponentsByOrder,
  type SerializedPageData,
} from '@/utils/serialization';

const homeComponents = sortComponentsByOrder(
  addComponentOrder(deserializePageData(homeJson as unknown as SerializedPageData).components),
);

export const HomePage: React.FC = () => {
  // Analytics tracking with automatic page views, scroll depth, and time on page
  useAnalytics('Awani - Luxury Alpaca Wool Clothing');

  const seo = seoData.home;
  const seoKeywords = Array.isArray(seo.keywords) ? seo.keywords.join(', ') : seo.keywords;
  const seoCanonical = 'canonicalUrl' in seo ? (seo as any).canonicalUrl : undefined;
  const seoStructured = 'structuredData' in seo ? (seo as any).structuredData : undefined;

  return (
    <div className="home-page">
      <SEOHead
        title={seo.title}
        description={seo.description}
        keywords={seoKeywords}
        canonicalUrl={seoCanonical}
        structuredData={seoStructured}
      />

      {/* Floating Shopping Bag Icon */}
      <FloatingShoppingBagIcon />

      <main className="main-content">
        <ContentRenderer components={homeComponents} />
      </main>

      <Footer
        brand="Awani"
        description="Luxury alpaca wool clothing made from organic fibers. Handcrafted by Peruvian artisans in the Sacred Valley. Sustainable high-end fashion."
        links={footerLinks}
        socialLinks={socialLinks}
        collapsible={true}
        defaultCollapsed={true}
      />
    </div>
  );
};
