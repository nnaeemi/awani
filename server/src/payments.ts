// The few Stripe calls the server makes, behind a small interface so tests
// can use a fake Stripe. The real one talks to Stripe with the secret key.

import Stripe from 'stripe';
import type { StripeSettings } from './config.js';

export type CheckoutSessionParams = Stripe.Checkout.SessionCreateParams;
export type CheckoutSession = Stripe.Checkout.Session;
export type StripeEvent = Stripe.Event;

export interface Payments {
  createCheckoutSession(params: CheckoutSessionParams): Promise<{ id: string; url: string | null }>;
  /** The session with its line items (and each item's product) and payment intent expanded. */
  getCheckoutSession(id: string): Promise<CheckoutSession>;
  /** Adds metadata to a payment, used to remember which emails were sent. */
  markPayment(paymentIntentId: string, metadata: Record<string, string>): Promise<void>;
  /** Checks the Stripe signature and returns the event. Throws if it doesn't match. */
  verifyWebhook(rawBody: Buffer, signature: string): StripeEvent;
}

export function stripePayments(settings: StripeSettings): Payments {
  const stripe = new Stripe(settings.secretKey, { maxNetworkRetries: 2, timeout: 20_000 });
  return {
    async createCheckoutSession(params) {
      const session = await stripe.checkout.sessions.create(params);
      return { id: session.id, url: session.url };
    },
    async getCheckoutSession(id) {
      return stripe.checkout.sessions.retrieve(id, {
        expand: ['line_items.data.price.product', 'payment_intent'],
      });
    },
    async markPayment(paymentIntentId, metadata) {
      await stripe.paymentIntents.update(paymentIntentId, { metadata });
    },
    verifyWebhook(rawBody, signature) {
      return stripe.webhooks.constructEvent(rawBody, signature, settings.webhookSecret);
    },
  };
}
