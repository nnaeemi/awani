// =============================================================================
// PAYMENT SERVICE
// =============================================================================
// Starts a Stripe Checkout session for the shopping bag.
// Phase 3 replaces this with a call to the AWANI server on Render, which
// prices the bag from the catalog instead of trusting the browser.

import type { PaymentConfig } from '@/types';

export interface CreateCheckoutSessionRequest {
  paymentConfig: PaymentConfig;
  customerEmail?: string;
  customerName?: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CreateCheckoutSessionResponse {
  sessionId: string;
  url: string;
  paymentConfig: PaymentConfig;
  isRecurring: boolean;
}

class PaymentService {
  private baseUrl = import.meta.env.VITE_FIREBASE_FUNCTIONS ?? '';

  /**
   * Create a Stripe checkout session
   */
  async createCheckoutSession(request: CreateCheckoutSessionRequest): Promise<CreateCheckoutSessionResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/createCheckoutSession`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        const errorData = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorData}`);
      }

      return await response.json();
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Failed to create checkout session');
    }
  }
}

export const paymentService = new PaymentService();
export default paymentService;
