// =============================================================================
// FOOTER COMPONENT
// =============================================================================

import React, { useState, useEffect, useRef } from 'react';
import { Heart, ChevronUp, ChevronDown } from 'lucide-react';
import type { NavItem } from '@/types';
import { Picture } from '@/components/ui/Picture';

interface FooterProps {
  brand?: string;
  description?: string;
  links?: NavItem[];
  socialLinks?: NavItem[];
  copyright?: string;
  privacyLink?: string;
  termsLink?: string;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export const Footer: React.FC<FooterProps> = ({
  brand = 'Awani',
  links = [],
  socialLinks = [],
  copyright = `© ${new Date().getFullYear()} Awani. All rights reserved.`,
  collapsible = false,
  defaultCollapsed = false,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const touchEndRef = useRef<{ x: number; y: number } | null>(null);
  const touchHoldTimerRef = useRef<NodeJS.Timeout | null>(null);
  const footerRef = useRef<HTMLElement>(null);

  const toggleFooter = () => {
    setIsCollapsed(prev => !prev);
  };

  // Listen for custom event from storybook keyboard navigation
  useEffect(() => {
    if (!collapsible) return;
    
    const handleToggleFooter = (e: Event) => {
      e.preventDefault();
      setIsCollapsed(prev => !prev);
    };
    
    // Listen on both window and document to ensure we catch it
    window.addEventListener('toggleFooter', handleToggleFooter);
    document.addEventListener('toggleFooter', handleToggleFooter);
    
    return () => {
      window.removeEventListener('toggleFooter', handleToggleFooter);
      document.removeEventListener('toggleFooter', handleToggleFooter);
    };
  }, [collapsible]);

  // Add class to body when footer is open to adjust layout
  useEffect(() => {
    if (!collapsible) return;
    
    if (!isCollapsed) {
      document.body.classList.add('footer-open');
    } else {
      document.body.classList.remove('footer-open');
    }
    
    return () => {
      document.body.classList.remove('footer-open');
    };
  }, [collapsible, isCollapsed]);

  // Touch swipe handlers for mobile - requires timed hold before swipe
  useEffect(() => {
    if (!collapsible) return;
    
    const HOLD_DURATION = 400; // Require 400ms hold before swipe is recognized
    const MIN_SWIPE_DISTANCE = 50;
    
    const handleTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) {
        touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
        touchEndRef.current = null;
        
        // Start hold timer - only allow swipe after hold duration
        touchHoldTimerRef.current = setTimeout(() => {
          // Hold completed - swipe can now be recognized
        }, HOLD_DURATION);
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch && touchStartRef.current) {
        touchEndRef.current = { x: touch.clientX, y: touch.clientY };
        
        // If user moves too much before hold completes, cancel the hold
        const deltaX = Math.abs(touch.clientX - touchStartRef.current.x);
        const deltaY = Math.abs(touch.clientY - touchStartRef.current.y);
        if (deltaX > 10 || deltaY > 10) {
          // User is moving - cancel hold timer if not enough time has passed
          const timeElapsed = Date.now() - touchStartRef.current.time;
          if (timeElapsed < HOLD_DURATION) {
            if (touchHoldTimerRef.current) {
              clearTimeout(touchHoldTimerRef.current);
              touchHoldTimerRef.current = null;
            }
          }
        }
      }
    };

    const handleTouchEnd = () => {
      // Clear hold timer
      if (touchHoldTimerRef.current) {
        clearTimeout(touchHoldTimerRef.current);
        touchHoldTimerRef.current = null;
      }
      
      if (!touchStartRef.current || !touchEndRef.current) {
        touchStartRef.current = null;
        touchEndRef.current = null;
        return;
      }
      
      const deltaX = touchEndRef.current.x - touchStartRef.current.x;
      const deltaY = touchEndRef.current.y - touchStartRef.current.y;
      const absDeltaX = Math.abs(deltaX);
      const absDeltaY = Math.abs(deltaY);
      const timeElapsed = Date.now() - touchStartRef.current.time;
      
      // Require minimum hold duration before recognizing swipe
      if (timeElapsed < HOLD_DURATION) {
        touchStartRef.current = null;
        touchEndRef.current = null;
        return;
      }
      
      // Require minimum swipe distance of 50px
      if (absDeltaY < MIN_SWIPE_DISTANCE) {
        touchStartRef.current = null;
        touchEndRef.current = null;
        return;
      }
      
      // Vertical swipe must be greater than horizontal to avoid conflicts with horizontal scrolling
      if (absDeltaY <= absDeltaX) {
        touchStartRef.current = null;
        touchEndRef.current = null;
        return;
      }
      
      // Swipe up (negative deltaY) - open footer if closed
      if (deltaY < 0 && isCollapsed) {
        setIsCollapsed(false);
      }
      // Swipe up or down when footer is open - close footer
      else if (!isCollapsed && absDeltaY >= MIN_SWIPE_DISTANCE) {
        setIsCollapsed(true);
      }
      
      // Reset touch state
      touchStartRef.current = null;
      touchEndRef.current = null;
    };

    const handleTouchCancel = () => {
      if (touchHoldTimerRef.current) {
        clearTimeout(touchHoldTimerRef.current);
        touchHoldTimerRef.current = null;
      }
      touchStartRef.current = null;
      touchEndRef.current = null;
    };

    // Add touch listeners to window for global swipe detection
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    
    return () => {
      if (touchHoldTimerRef.current) {
        clearTimeout(touchHoldTimerRef.current);
      }
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [collapsible, isCollapsed]);

  return (
    <>
      {collapsible && (
        <button
          className="footer-toggle-button"
          onClick={toggleFooter}
          aria-label={isCollapsed ? 'Show footer' : 'Hide footer'}
          aria-expanded={!isCollapsed}
        >
          {isCollapsed ? (
            <>
              <ChevronUp size={20} />
              <span>Show Footer</span>
            </>
          ) : (
            <>
              <ChevronDown size={20} />
              <span>Hide Footer</span>
            </>
          )}
        </button>
      )}
      <footer 
        ref={footerRef}
        className={`footer ${collapsible ? 'collapsible' : ''} ${isCollapsed ? 'collapsed' : ''}`}
      >
        <div className="container">
          <div className="footer-content">
            {/* Brand Section - Left Side */}
            <div className="footer-brand">
              <Picture
                src="/images/logo.png"
                sizes="100px"
                alt={`${brand} logo`}
                className="footer-logo"
                width="48"
                height="48"
              />
              <h3 className="brand-text">{brand}</h3>
            </div>

            {/* Links and Social Section - Right Side */}
            <div className="footer-right-group">
              {/* Links Column */}
              <div className="footer-links">
                <h4>Links</h4>
                {links.map((link, index) => (
                  <a
                    key={index}
                    href={link.href}
                    target={link.external ? '_blank' : undefined}
                    rel={link.external ? 'noopener noreferrer' : undefined}
                  >
                    {link.label}
                  </a>
                ))}
              </div>

              {/* Social Column */}
              {socialLinks.length > 0 && (
                <div className="footer-social">
                  <h4>Connect</h4>
                  {socialLinks.map((link, index) => (
                    <a
                      key={index}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={link.label}
                    >
                      {link.label}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="footer-bottom">
            <p>
              Made with &nbsp;<Heart size={16} style={{ color: 'var(--color-error-700)' }} />&nbsp; by{' '}
              <a href="https://alexfinger.com" target="_blank" rel="noopener noreferrer">
               Alex Finger Consulting
              </a> | {copyright}
            </p>
          </div>
        </div>
      </footer>
    </>
  );
};
