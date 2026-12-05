// =============================================================================
// CONTACT FORM COMPONENT
// =============================================================================

import React, { useState } from 'react';
import { Button } from '@/components/Button';
import { cn } from '@/utils';
import { useFormAnalytics } from '@/hooks/useAnalytics';

/** The AWANI server (see server/). */
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
/** Shown when sending fails, so people can still reach AWANI. */
const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL ?? '';

/** Keeps the spam-catching field off screen and out of reach for people. */
const honeypotStyle: React.CSSProperties = {
  position: 'absolute',
  left: '-10000px',
  top: 'auto',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
};

interface ContactFormData {
  name: string;
  email: string;
  message: string;
}

interface FormErrors {
  name?: string;
  email?: string;
  message?: string;
}

interface ContactFormProps {
  className?: string;
  onSubmit?: (data: ContactFormData) => void;
}

export const ContactForm: React.FC<ContactFormProps> = ({ 
  className, 
  onSubmit 
}) => {
  const [formData, setFormData] = useState<ContactFormData>({
    name: '',
    email: '',
    message: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string>('');
  // Hidden from people; bots that fill every field get caught by the server.
  const [honeypot, setHoneypot] = useState('');

  // Analytics tracking
  const { trackFormStart, trackFormSubmission, trackFieldInteraction } = 
    useFormAnalytics('contact_form');

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    // Name validation
    if (!formData.name.trim()) {
      newErrors.name = 'Name is required';
    } else if (formData.name.trim().length < 2) {
      newErrors.name = 'Name must be at least 2 characters';
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!emailRegex.test(formData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    // Message validation
    if (!formData.message.trim()) {
      newErrors.message = 'Message is required';
    } else if (formData.message.trim().length < 10) {
      newErrors.message = 'Message must be at least 10 characters';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;
    
    // Track field interaction
    trackFieldInteraction(name);
    
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));

    // Clear error for this field when user starts typing
    if (errors[name as keyof FormErrors]) {
      setErrors(prev => ({
        ...prev,
        [name]: undefined
      }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    
    // Track form start
    trackFormStart();
    
    if (!validateForm()) {
      trackFormSubmission(false);
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, website: honeypot }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (response.status === 400 && body?.fields) {
          setErrors(body.fields as FormErrors);
          trackFormSubmission(false);
          return;
        }
        throw new Error(response.status === 429 ? 'rate_limited' : `status ${response.status}`);
      }

      trackFormSubmission(true);
      if (onSubmit) {
        onSubmit(formData);
      }
      setIsSubmitted(true);
    } catch (error) {
      // Never say "sent" when it wasn't.
      trackFormSubmission(false);
      const lead =
        error instanceof Error && error.message === 'rate_limited'
          ? 'You have sent several messages in a short time. Please try again in a little while'
          : "Your message didn't send. Please try again in a few minutes";
      setSubmitError(CONTACT_EMAIL ? `${lead}, or write to us at ${CONTACT_EMAIL}.` : `${lead}.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSubmitted) {
    return (
      <div className={cn('contact-form-success', className)}>
        <div className="success-message">
          <h3>Thank You!</h3>
          <p>Your message has been sent successfully. I'll get back to you within 24 hours to answer your questions about our collections.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setIsSubmitted(false);
              setErrors({});
              setSubmitError('');
              setFormData({
                name: '',
                email: '',
                message: '',
              });
            }}
          >
            Send Another Message
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form id="contact-form" className={cn('contact-form', className)} onSubmit={handleSubmit}>
      <div style={honeypotStyle} aria-hidden="true">
        <label htmlFor="website">Leave this empty</label>
        <input
          type="text"
          id="website"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      {submitError && (
        <div className="form-error" role="alert">
          <p>{submitError}</p>
        </div>
      )}

      <div className="form-row">
        <div className="input-group">
          <label htmlFor="name">Full Name *</label>
          <input
            type="text"
            id="name"
            name="name"
            value={formData.name}
            onChange={handleInputChange}
            className={errors.name ? 'error' : ''}
            placeholder="Your full name"
          />
          {errors.name && <span className="field-error">{errors.name}</span>}
        </div>
        <div className="input-group">
          <label htmlFor="email">Email Address *</label>
          <input
            type="email"
            id="email"
            name="email"
            value={formData.email}
            onChange={handleInputChange}
            className={errors.email ? 'error' : ''}
            placeholder="your@email.com"
          />
          {errors.email && <span className="field-error">{errors.email}</span>}
        </div>
      </div>


      <div className="input-group">
        <label htmlFor="message">Message *</label>
        <textarea
          id="message"
          name="message"
          value={formData.message}
          onChange={handleInputChange}
          className={errors.message ? 'error' : ''}
          rows={6}
          placeholder="Tell us about the piece you're interested in, ask questions about sizing or care, or let us know how we can help..."
        />
        {errors.message && <span className="field-error">{errors.message}</span>}
      </div>

      <div className="form-actions">
        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isSubmitting}
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Sending...' : 'Send Message'}
        </Button>
      </div>
    </form>
  );
};
