// =============================================================================
// PAYMENT SUCCESS PAGE
// =============================================================================

import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle, ArrowRight, Mail, Clock } from 'lucide-react';
import { Button } from '@/components/Button';
import { SEOHead } from '@/components/SEO';
import { useShoppingBag } from '@/contexts/ShoppingBagContext';
import { getCheckoutSummary } from '@/services/payment';
import { colorsText } from '@/data/catalog';

interface PaymentDetails {
  sessionId: string;
  paid: boolean;
  amount: string;
  items: string;
}

export const PaymentSuccessPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { clearBag } = useShoppingBag();

  const sessionId = searchParams.get('session_id');

  useEffect(() => {
    if (!sessionId) {
      setIsLoading(false);
      setError('missing');
      return;
    }
    let canceled = false;
    getCheckoutSummary(sessionId)
      .then((summary) => {
        if (canceled) return;
        const amount = new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: summary.currency.toUpperCase() || 'USD',
        }).format(summary.total / 100);
        setPaymentDetails({
          sessionId,
          paid: summary.paid,
          amount,
          items: summary.items
            .map((i) => {
              const colors = i.garmentColor && i.weaveColor ? ` (${colorsText(i.garmentColor, i.weaveColor)})` : '';
              return `${i.name}${colors}${i.quantity > 1 ? ` x${i.quantity}` : ''}`;
            })
            .join(', '),
        });
        // Keep the bag until the payment has really gone through.
        if (summary.paid) clearBag();
      })
      .catch(() => {
        if (!canceled) setError('lookup');
      })
      .finally(() => {
        if (!canceled) setIsLoading(false);
      });
    return () => {
      canceled = true;
    };
  }, [sessionId, clearBag]);

  if (isLoading) {
    return (
      <div className="payment-success">
        <div className="container">
          <div className="loading-state">
            <Clock size={48} className="spinning" />
            <h2>Processing Your Payment</h2>
            <p>Please wait while we confirm your payment...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="payment-success">
        <div className="container">
          <div className="error-state">
            <h2>Unable to Load Payment Details</h2>
            <p>We couldn't load your order details just now. If your payment went through, you'll receive a confirmation email within a few minutes.</p>
            <Button variant="primary" onClick={() => navigate('/')}>
              Return Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <SEOHead
        title="Payment Successful - Awani"
        description="Your payment has been processed successfully. Thank you for your business!"
        keywords={['payment success', 'thank you', 'payment confirmed'].join(', ')}
        canonicalUrl="/payment/success"
      />
      <div className="payment-success">
        <div className="container">
          <div className="success-content">
            <div className="success-icon">
              <CheckCircle size={64} />
            </div>
            
            <h1>{paymentDetails?.paid === false ? 'Payment Processing' : 'Payment Successful!'}</h1>
            <p className="success-message">
              {paymentDetails?.paid === false
                ? "Your payment is still being confirmed. We'll email you as soon as it goes through."
                : 'Thank you for your order. Your payment has been processed successfully.'}
            </p>

            {paymentDetails && (
              <div className="payment-details">
                <div className="detail-item">
                  <span className="label">Transaction ID:</span>
                  <span className="value">{paymentDetails.sessionId}</span>
                </div>
                <div className="detail-item">
                  <span className="label">Amount:</span>
                  <span className="value">{paymentDetails.amount}</span>
                </div>
                <div className="detail-item">
                  <span className="label">Items:</span>
                  <span className="value">{paymentDetails.items}</span>
                </div>
              </div>
            )}

            <div className="next-steps">
              <h3>What's Next?</h3>
              <ul>
                <li>
                  <Mail size={16} />
                  <span>You'll receive a confirmation email with care instructions within a few minutes</span>
                </li>
                <li>
                  <Clock size={16} />
                  <span>We'll email you again when your order ships</span>
                </li>
              </ul>
            </div>

            <div className="action-buttons">
              <Button 
                variant="primary" 
                onClick={() => navigate('/')}
              >
                Return Home
                <ArrowRight size={16} />
              </Button>
              <Button 
                variant="secondary" 
                onClick={() => navigate('/#story-and-contact')}
              >
                Contact Support
              </Button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default PaymentSuccessPage;
