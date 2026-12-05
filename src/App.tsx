// =============================================================================
// MAIN APP COMPONENT
// =============================================================================

import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { HomePage } from '@/pages/HomePage';
import { TermsPage } from '@/pages/TermsPage';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { PaymentSuccessPage } from '@/pages/PaymentSuccessPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ToastProvider } from '@/contexts/ToastContext';
import { ShoppingBagProvider } from '@/contexts/ShoppingBagContext';
import { ToastPortal, BackToTop } from '@/components/ui';
import { ShoppingBagModal } from '@/components/ShoppingBag';
import { NotFoundHandler } from '@/components/NotFoundHandler';
import '@/styles/main.scss';

// Woven Book prototypes: loaded only when visited, never linked from the site.
const BookIndex = lazy(() => import('@/prototypes/woven-book/BookIndex'));
const WovenBook = lazy(() => import('@/prototypes/woven-book/WovenBook'));

function App() {
  return (
    <HelmetProvider>
      <ToastProvider>
        <ShoppingBagProvider>
          <Router
          future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}
        >
        <NotFoundHandler>
          <div className="app">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/payment/success" element={<PaymentSuccessPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/book" element={<Suspense fallback={null}><BookIndex /></Suspense>} />
              <Route path="/book/:direction" element={<Suspense fallback={null}><WovenBook /></Suspense>} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>
        </NotFoundHandler>
        <ToastPortal />
        <BackToTop />
        <ShoppingBagModal />
      </Router>
      </ShoppingBagProvider>
      </ToastProvider>
    </HelmetProvider>
  );
}

export default App;
