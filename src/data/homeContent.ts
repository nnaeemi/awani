// =============================================================================
// AWANI - LUXURY ALPACA WOOL CLOTHING
// =============================================================================
// Navigation and footer links. Homepage content lives in src/data/json/home.json.

import type { NavItem } from '@/types';

// Navigation items
export const navItems: NavItem[] = [
  { label: 'Our Story', href: '/about' },
  { label: 'Collections', href: '/collections' },
];

// Footer links
export const footerLinks: NavItem[] = [
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Terms of Service', href: '/terms' },
  { label: 'Shipping & Returns', href: '/terms#shipping', external: true },
];

export const socialLinks: NavItem[] = [
  { label: 'Instagram', href: 'https://instagram.com/awani', external: true },
  { label: 'Email', href: '/about#contact-form', external: false },
];
