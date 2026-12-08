// Customer-facing words used by the server, in one place so they are easy to
// review and change. DRAFTS: waiting for Neema's approval (2026-12-05).
// No em dashes anywhere in customer-facing copy.

/** Shown on the Stripe payment page, above the pay button. Max 1200 characters. */
export const CHECKOUT_NOTE =
  'Made by hand in the Sacred Valley of Peru. Shipping is included in the price. ' +
  'Care: hand wash only, in cool water with natural shampoo. Lay flat to dry, out of the sun.';

/** A made-to-order piece's colors, e.g. "Ivory with a Sand weave". The site uses the same words (src/data/catalog.ts). */
export const colorsText = (garment: string, weave: string) => `${garment} with a ${weave} weave`;

/** Starts the list of chosen colors on the Stripe payment page, before CHECKOUT_NOTE. */
export const YOUR_COLORS = 'Your colors:';

/** Full care instructions for the confirmation email (same words as the site's care section). */
export const CARE = {
  heading: 'Caring for your alpaca',
  warning: 'Hand wash only. A washing machine will ruin these garments.',
  washing: [
    'Fill a basin with cool to lukewarm water.',
    'Add a small amount of natural shampoo (no bleach, no softeners).',
    'Gently submerge the garment. Swirl softly. Do not rub, stretch, or wring.',
    'Let soak for 3 to 5 minutes. Rinse gently in clean water.',
  ],
  drying: [
    'Gently press excess water out. Do not twist.',
    'Lay flat on a towel in a shaded, ventilated space.',
    'Let it air dry fully. Avoid direct sun.',
  ],
  remember:
    "Alpaca breathes with you. These garments rarely ask to be washed, just aired out. Let them rest between wears, and they'll soften and reshape over time.",
};

export const CONFIRMATION = {
  subject: 'Your AWANI order',
  greeting: (firstName: string) => (firstName ? `Hi ${firstName},` : 'Hello,'),
  thanks: 'Thank you for your order. Here is what you chose:',
  shippingIncluded: 'Shipping included',
  shippingTo: 'Shipping to',
  nextHeading: 'What happens next',
  // TODO(Neema): add a delivery time once it is decided.
  next: "We'll email you again when your piece ships, with tracking. If you have a question, just reply to this email.",
  signoff: 'With gratitude,',
  signature: 'AWANI',
};

/** Sent by Neema with: npm run orders:email -- <order> --stage production --send */
export const PRODUCTION = {
  subject: 'Your AWANI piece is being made',
  body: [
    'Your order is now in the hands of our artisans in the Sacred Valley.',
    "Every piece is made by hand, so it takes the time it takes. We'll email you again when it ships, with tracking.",
  ],
};

/** Sent by Neema with: npm run orders:email -- <order> --stage shipped --tracking ... --send */
export const SHIPPED = {
  subject: 'Your AWANI order has shipped',
  body: ['Your order is on its way.'],
  tracking: 'Tracking number',
  trackingLink: 'Track your package',
  closing: 'A reminder: hand wash only, in cool water with natural shampoo. Lay flat to dry, out of the sun. We hope it walks beside you for a long time.',
};
