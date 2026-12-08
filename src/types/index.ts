// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

import type { ReactNode } from 'react';

// User Types
// -----------------------------------------------------------------------------
export interface User {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserProfile {
  uid: string;
  firstName: string;
  lastName: string;
  bio?: string;
  website?: string;
  location?: string;
  avatar?: string;
}

// Content Types
// -----------------------------------------------------------------------------
export interface ButtonConfig {
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  action?: 'scroll' | 'external' | 'internal' | 'payment';
  target?: string;
  url?: string;
  paymentType?: PaymentType;
  paymentConfig?: PaymentConfig;
}

export interface CardConfig {
  title: string;
  subtitle?: string;
  content?: string;
  image?: string;
  imageCredit?: string;
  button?: ButtonConfig;
  buttons?: ButtonConfig[];
  metadata?: {
    technologies?: string[];
    status?: string;
    launchDate?: string;
    features?: string[];
  };
}

export interface FeatureConfig {
  title: string;
  description: string;
  icon?: string;
}

export interface StatConfig {
  number: string;
  label: string;
  description?: string;
}

export interface TestimonialConfig {
  name: string;
  role: string;
  company?: string;
  body: string;
  avatar?: string;
  rating?: number;
}

export interface GalleryItemConfig {
  image: string;
  alt: string;
  title?: string;
  description?: string;
  link?: string;
}

export interface TimelineItemConfig {
  date: string;
  title: string;
  content: string;
  icon?: string;
  image?: string;
}

export interface PricingTierConfig {
  name: string;
  price: string;
  period?: string;
  description?: string;
  features: string[];
  popular?: boolean;
  button?: ButtonConfig;
  paymentConfig?: PaymentConfig;
}

// Payment Types
export type PaymentType = 
  | 'one-time' 
  | 'recurring-weekly' 
  | 'recurring-monthly' 
  | 'recurring-yearly';

export type PaymentCategory = 
  | 'professional-services'
  | 'subscription-content'
  | 'course-package'
  | 'consultation';

export interface PaymentConfig {
  type: PaymentType;
  category: PaymentCategory;
  amount: number; // Amount in cents
  currency: string;
  name: string;
  description: string;
  interval?: 'week' | 'month' | 'year'; // For recurring payments
  intervalCount?: number; // For recurring payments (e.g., every 2 weeks)
  stripePriceId?: string; // For existing Stripe prices
  metadata?: Record<string, string>;
  successUrl?: string;
  cancelUrl?: string;
}

export interface PaymentIntentData {
  amount: number;
  currency?: string;
  metadata?: Record<string, string>;
  paymentConfig: PaymentConfig;
}

export interface CheckoutSessionData {
  paymentConfig: PaymentConfig;
  customerEmail?: string;
  customerName?: string;
  successUrl: string;
  cancelUrl: string;
}

export interface FAQItemConfig {
  question: string;
  answer: string;
  category?: string;
}

export interface TeamMemberConfig {
  name: string;
  role: string;
  bio?: string;
  avatar?: string;
  social?: {
    linkedin?: string;
    twitter?: string;
    github?: string;
    email?: string;
  };
}

export interface LogoItemConfig {
  name: string;
  logo: string;
  url?: string;
  alt?: string;
}

export interface ContentComponent {
  id: string;
  type: ContentType;
  title: string;
  content: string;
  order?: number;  // Display order for components
  fullWidth?: boolean;
  metadata?: {
    buttons?: ButtonConfig[];
    cards?: CardConfig[];
    features?: FeatureConfig[];
    stats?: StatConfig[];
    testimonials?: TestimonialConfig[];
    gallery?: GalleryItemConfig[];
    galleryItems?: any[]; // For story-gallery
    timeline?: TimelineItemConfig[];
    pricing?: PricingTierConfig[];
    faqs?: FAQItemConfig[];
    team?: TeamMemberConfig[];
    logos?: LogoItemConfig[];
    columns?: number;
    gap?: 'sm' | 'md' | 'lg';
    textAlign?: 'left' | 'center' | 'right';
    maxWidth?: number;
    backgroundImage?: string;
    overlayOpacity?: number;
    minHeight?: string;
    image?: string;
    backgroundColor?: string;
    // StoryGallery specific properties
    showTitles?: boolean;
    showDescriptions?: boolean;
    showCategories?: boolean;
    showTags?: boolean;
    imageHeight?: string;
    // ImageShowcase specific properties
    overlayColor?: string;
    textColor?: string;
    showOverlay?: boolean;
    // Text section with image properties
    imagePosition?: 'left' | 'right' | 'top'; // For text components with images
    imageAlt?: string; // Alt text for the image
    imageCaption?: string; // Caption for the image
    // Hero section properties
    imageCredit?: string; // HTML string for image credit (e.g., "Photo by <a href='...'>Photographer</a>")
    logo?: string; // Logo image path
    showLogo?: boolean; // Whether to show logo in hero
    // Benefits section properties
    benefits?: {
      title: string;
      description: string;
      icon?: string;
      highlight?: boolean;
      conditions?: string[];
    }[];
    // Storybook hero properties
    pages?: ContentComponent[]; // Array of components to display as book pages
    // Two-column section properties
    leftComponent?: ContentComponent; // Left column component
    rightComponent?: ContentComponent; // Right column component
    // Products component properties
    category?: string | string[]; // Category filter for products (single category or array of categories)
  };
  createdAt: Date;
  updatedAt: Date;
}

export type ContentType =
  | 'hero'
  | 'storybook-hero'
  | 'text'
  | 'image'
  | 'card'
  | 'gallery'
  | 'story-gallery'
  | 'testimonial'
  | 'cta'
  | 'features'
  | 'stats'
  | 'timeline'
  | 'pricing'
  | 'products'
  | 'collection'
  | 'faq'
  | 'team'
  | 'logo-cloud'
  | 'newsletter'
  | 'image-showcase'
  | 'benefits'
  | 'contact-form'
  | 'two-column';

// Theme Types
// -----------------------------------------------------------------------------
export type Theme = 'light' | 'dark' | 'high-contrast' | 'blue' | 'green' | 'purple' | 'orange';

// Component Props Types
// -----------------------------------------------------------------------------
export interface BaseComponentProps {
  className?: string;
  children?: ReactNode;
}

export interface ContentComponentProps extends BaseComponentProps {
  component: ContentComponent;
}

export interface ButtonProps extends BaseComponentProps {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
}

export interface CardProps extends BaseComponentProps {
  title?: string;
  subtitle?: string;
  image?: string;
  imageCredit?: string;
  actions?: ReactNode;
}

export interface InputProps extends BaseComponentProps {
  type?: 'text' | 'email' | 'password' | 'number' | 'tel' | 'url';
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  label?: string;
}

// Firebase Types
// -----------------------------------------------------------------------------
export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  databaseURL?: string;
}

// API Response Types
// -----------------------------------------------------------------------------
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Form Types
// -----------------------------------------------------------------------------
export interface ContactForm {
  name: string;
  email: string;
  subject: string;
  message: string;
}

export interface NewsletterForm {
  email: string;
}

// Navigation Types
// -----------------------------------------------------------------------------
export interface NavItem {
  label: string;
  href: string;
  external?: boolean;
  children?: NavItem[];
}

// SEO Types
// -----------------------------------------------------------------------------
export interface SEOData {
  title: string;
  description: string;
  keywords?: string[];
  image?: string;
  url?: string;
  type?: 'website' | 'article';
}

// Utility Types
// -----------------------------------------------------------------------------
export type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>;
export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};
