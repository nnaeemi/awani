// =============================================================================
// STORYBOOK HERO COMPONENT
// =============================================================================
// A hero component that displays multiple components as book pages with
// left-to-right navigation

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Keyboard, Pointer, ChevronLeft, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react';
import type { ContentComponent } from '@/types';
import { ContentRenderer } from '@/components/ContentRenderer';
import leftCornerAnimated from '@/assets/images/left-animated.webp';
import rightCornerAnimated from '@/assets/images/right-animated.webp';
import leftCornerStill from '@/assets/images/left-still.gif';
import rightCornerStill from '@/assets/images/right-still.gif';
import './StorybookHero.scss';

interface StorybookHeroProps {
  component: ContentComponent;
}

/**
 * Storybook Hero Component
 * Displays components as book pages with left-to-right navigation
 */
export const StorybookHero: React.FC<StorybookHeroProps> = ({ component }) => {
  const { id, metadata } = component;
  
  // Get pages from metadata - each page is a full component
  const pages: ContentComponent[] = metadata?.pages || [];
  
  
  // Initialize currentPage from URL hash if present
  // Note: #hero-home is treated as first page (index 0) with no hash
  const getInitialPage = (): number => {
    if (typeof window === 'undefined') return 0;
    const hash = window.location.hash.replace('#', '');
    if (hash) {
      // If hash is hero-home, treat as first page (will remove hash on mount)
      if (hash === 'hero-home') {
        return 0;
      }
      const pageIndex = pages.findIndex(page => page.id === hash);
      return pageIndex >= 0 ? pageIndex : 0;
    }
    return 0;
  };

  const [currentPage, setCurrentPage] = useState(getInitialPage);
  const [isTurning, setIsTurning] = useState(false);
  const [direction, setDirection] = useState<'next' | 'prev' | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  
  // Touch swipe states for smooth dragging
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null);
  const [touchCurrent, setTouchCurrent] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  
  // Use refs to avoid stale closures in event listeners
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const touchCurrentRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const isTurningRef = useRef<boolean>(false);
  const currentPageRef = useRef<number>(currentPage);
  const pagesLengthRef = useRef<number>(pages.length);
  const goToPageRef = useRef<(pageIndex: number, dir: 'next' | 'prev') => void>(() => {
    // Placeholder - will be set in useEffect
  });
  
  // Define goToPage before useEffects that reference it
  const goToPage = useCallback((pageIndex: number, dir: 'next' | 'prev', updateHash = true) => {
    if (pageIndex < 0 || pageIndex >= pages.length || isTurning) return;
    
    setDirection(dir);
    setIsTurning(true);
    setTouchStart(null);
    setTouchCurrent(null);
    setIsDragging(false);
    
    // Update URL hash for deep linking
    // First page (index 0) should have no hash - just root URL
    if (updateHash && typeof window !== 'undefined' && pages[pageIndex]) {
      if (pageIndex === 0) {
        // Remove hash for first page - use root URL
        window.history.replaceState(null, '', window.location.pathname);
      } else {
        // Other pages use hash for deep linking
        const newHash = pages[pageIndex].id;
        window.history.replaceState(null, '', `#${newHash}`);
      }
    }
    
    setTimeout(() => {
      setCurrentPage(pageIndex);
      setIsTurning(false);
      setDirection(null);
    }, 600); // Match animation duration
  }, [pages, isTurning]);
  
  // Handle hash changes for deep linking
  useEffect(() => {
    const handleHashChange = () => {
      if (typeof window === 'undefined') return;
      const hash = window.location.hash.replace('#', '');
      if (hash) {
        const pageIndex = pages.findIndex(page => page.id === hash);
        if (pageIndex >= 0 && pageIndex !== currentPage && !isTurning) {
          goToPage(pageIndex, pageIndex > currentPage ? 'next' : 'prev', false);
        }
      } else {
        // No hash means we should be on the first page
        if (currentPage !== 0 && !isTurning) {
          goToPage(0, 'prev', false);
        }
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [pages, currentPage, isTurning, goToPage]);
  
  // Initialize URL on mount - ensure first page has no hash
  useEffect(() => {
    if (typeof window === 'undefined' || pages.length === 0) return;
    
    const hash = window.location.hash.replace('#', '');
    
    // On mount, if hash is hero-home, remove it (first page should have no hash)
    if (hash === 'hero-home') {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []); // Only run on mount
  
  // Monitor currentPage and ensure first page always has no hash
  useEffect(() => {
    if (typeof window === 'undefined' || pages.length === 0) return;
    
    // If we're on the first page and there's a hash, remove it
    if (currentPage === 0 && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [currentPage, pages.length]); // Run when currentPage changes

  // Detect mobile device
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768 || 'ontouchstart' in window);
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Keep refs in sync with state
  useEffect(() => {
    isTurningRef.current = isTurning;
    currentPageRef.current = currentPage;
    pagesLengthRef.current = pages.length;
    goToPageRef.current = goToPage;
  }, [isTurning, currentPage, pages.length, goToPage]);
  
  useEffect(() => {
    touchStartRef.current = touchStart;
    touchCurrentRef.current = touchCurrent;
    isDraggingRef.current = isDragging;
  }, [touchStart, touchCurrent, isDragging]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (isTurning || isDragging) return;
      
      if (e.key === 'ArrowLeft' && currentPage > 0) {
        goToPage(currentPage - 1, 'prev');
      } else if (e.key === 'ArrowRight' && currentPage < pages.length - 1) {
        goToPage(currentPage + 1, 'next');
      } else if (e.key === 'ArrowDown') {
        // Toggle footer with down arrow key
        e.preventDefault();
        const event = new CustomEvent('toggleFooter', {
          bubbles: true,
          cancelable: true,
        });
        window.dispatchEvent(event);
        document.dispatchEvent(event);
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [currentPage, pages.length, isTurning, isDragging, goToPage]);

  // Simple touch handlers for mobile swipe
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || pages.length === 0) return;

    let startX = 0;
    let startY = 0;

    const handleTouchStart = (e: TouchEvent) => {
      if (isTurningRef.current) return;
      
      const touch = e.touches[0];
      if (!touch) return;
      
      startX = touch.clientX;
      startY = touch.clientY;
      isDraggingRef.current = true;
      setIsDragging(true);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isDraggingRef.current || isTurningRef.current) return;
      
      const touch = e.touches[0];
      if (!touch) return;
      
      const deltaX = Math.abs(touch.clientX - startX);
      const deltaY = Math.abs(touch.clientY - startY);
      
      // If horizontal movement is dominant, prevent scrolling
      if (deltaX > 10 && deltaX > deltaY) {
        e.preventDefault();
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!isDraggingRef.current) {
        isDraggingRef.current = false;
        setIsDragging(false);
        return;
      }
      
      const touch = e.changedTouches[0];
      if (!touch) {
        isDraggingRef.current = false;
        setIsDragging(false);
        return;
      }
      
      const endX = touch.clientX;
      const endY = touch.clientY;
      
      const deltaX = startX - endX; // Positive = left swipe, Negative = right swipe
      const deltaY = Math.abs(endY - startY);
      const swipeDistance = Math.abs(deltaX);
      
      // Reset state
      isDraggingRef.current = false;
      setIsDragging(false);
      
      // Require at least 50px horizontal swipe and horizontal must be greater than vertical
      if (swipeDistance < 50 || swipeDistance <= deltaY) {
        return;
      }
      
      // Change page based on swipe direction
      const pageIndex = currentPageRef.current;
      if (deltaX > 0 && pageIndex < pagesLengthRef.current - 1) {
        // Swiped left - next page
        goToPageRef.current(pageIndex + 1, 'next');
      } else if (deltaX < 0 && pageIndex > 0) {
        // Swiped right - previous page
        goToPageRef.current(pageIndex - 1, 'prev');
      }
    };

    const handleTouchCancel = () => {
      isDraggingRef.current = false;
      setIsDragging(false);
    };

    wrapper.addEventListener('touchstart', handleTouchStart, { passive: false });
    wrapper.addEventListener('touchmove', handleTouchMove, { passive: false });
    wrapper.addEventListener('touchend', handleTouchEnd, { passive: true });
    wrapper.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      wrapper.removeEventListener('touchstart', handleTouchStart);
      wrapper.removeEventListener('touchmove', handleTouchMove);
      wrapper.removeEventListener('touchend', handleTouchEnd);
      wrapper.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, []); // Empty dependency array - all values accessed via refs

  // Calculate drag offset for visual feedback
  const getDragOffset = (): number => {
    if (!isDragging || touchStart === null || touchCurrent === null) return 0;
    return touchCurrent - touchStart.x;
  };

  // Calculate transform for current page during drag
  const getCurrentPageTransform = (index: number): string => {
    const baseTransform = (index - currentPage) * 100;
    
    if (isDragging && touchStart !== null && touchCurrent !== null) {
      const dragOffset = getDragOffset();
      const screenWidth = window.innerWidth || 375; // Fallback width
      
      // Convert pixel offset to percentage
      const dragPercentage = (dragOffset / screenWidth) * 100;
      
      // Limit drag range (can drag up to 100% in either direction)
      const maxDrag = 100;
      const clampedDrag = Math.max(-maxDrag, Math.min(maxDrag, dragPercentage));
      
      // Current page moves with drag
      if (index === currentPage) {
        const newTransform = baseTransform + clampedDrag;
        return `translateX(${newTransform}%)`;
      }
      
      // Next page (when dragging left) slides in from right
      if (index === currentPage + 1 && clampedDrag < 0 && currentPage < pages.length - 1) {
        const newTransform = baseTransform + clampedDrag;
        return `translateX(${newTransform}%)`;
      }
      
      // Previous page (when dragging right) slides in from left
      if (index === currentPage - 1 && clampedDrag > 0 && currentPage > 0) {
        const newTransform = baseTransform + clampedDrag;
        return `translateX(${newTransform}%)`;
      }
    }
    
    return `translateX(${baseTransform}%)`;
  };

  // Determine if adjacent page should be visible during drag
  const shouldShowAdjacentPage = (index: number): boolean => {
    if (!isDragging || touchStart === null || touchCurrent === null) return false;
    
    const dragOffset = getDragOffset();
    const isDraggingLeft = dragOffset < 0;
    const isDraggingRight = dragOffset > 0;
    
    // Show next page when dragging left
    if (isDraggingLeft && index === currentPage + 1 && currentPage < pages.length - 1) {
      return true;
    }
    // Show previous page when dragging right
    if (isDraggingRight && index === currentPage - 1 && currentPage > 0) {
      return true;
    }
    
    return false;
  };

  const nextPage = () => {
    if (currentPage < pages.length - 1) {
      goToPage(currentPage + 1, 'next');
    }
  };

  const prevPage = () => {
    if (currentPage > 0) {
      goToPage(currentPage - 1, 'prev');
    }
  };

  if (pages.length === 0) {
    return null;
  }

  const showPrevButton = currentPage > 0;
  const showNextButton = currentPage < pages.length - 1;

  return (
    <section 
      id={id} 
      className="storybook-hero"
    >
      <div className="storybook-container">
        {/* Page Container - Full Width */}
        <div 
          ref={wrapperRef}
          className="storybook-pages-wrapper"
        >
          {pages.map((page, index) => {
            const isActive = index === currentPage;
            const isPrev = index < currentPage;
            const isNext = index > currentPage;
            const isSliding = isTurning && isActive;
            const showAdjacent = shouldShowAdjacentPage(index);
            
            return (
              <div
                key={page.id}
                className={`storybook-page ${isActive ? 'active' : ''} ${isPrev ? 'prev' : ''} ${isNext ? 'next' : ''} ${isSliding ? `sliding-${direction}` : ''} ${isDragging ? 'dragging' : ''} ${showAdjacent ? 'adjacent-visible' : ''}`}
                style={{
                  transform: getCurrentPageTransform(index),
                  transition: isDragging ? 'none' : 'transform 0.6s cubic-bezier(0.645, 0.045, 0.355, 1)',
                }}
              >
                <div className="storybook-page-content">
                  <ContentRenderer components={[page]} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Navigation Container */}
        <div className="storybook-navigation">
          {/* Curled Page Corner Navigation - Always render to maintain centering */}
          <button
            className={`storybook-corner storybook-corner-prev ${!showPrevButton ? 'hidden' : ''}`}
            onClick={prevPage}
            aria-label="Previous page"
            disabled={isTurning || !showPrevButton}
            type="button"
          >
            <img 
              src={isTurning && direction === 'prev' ? leftCornerAnimated : leftCornerStill} 
              alt="Previous page"
              className="corner-image"
            />
          </button>

          {/* Centered Controls */}
          <div className="storybook-center-controls">
            {/* Keyboard Navigation Graphic */}
            <div className="storybook-keyboard-nav">
              {/* Left Arrow - Previous Page */}
              {showPrevButton && (
                <button
                  className="storybook-nav-arrow storybook-nav-arrow-left"
                  onClick={prevPage}
                  aria-label="Previous page (Left Arrow Key)"
                  disabled={isTurning}
                  type="button"
                  title="Previous page (←)"
                >
                  <ChevronLeft size={20} />
                </button>
              )}
              
              {/* Keyboard/Touch Icon */}
              <div className="storybook-keyboard-icon">
                {isMobile ? (
                  <Pointer size={32} className="touch-icon" />
                ) : (
                  <Keyboard size={32} />
                )}
              </div>
              
              {/* Right Arrow - Next Page */}
              {showNextButton && (
                <button
                  className="storybook-nav-arrow storybook-nav-arrow-right"
                  onClick={nextPage}
                  aria-label="Next page (Right Arrow Key)"
                  disabled={isTurning}
                  type="button"
                  title="Next page (→)"
                >
                  <ChevronRight size={20} />
                </button>
              )}
              
              {/* Up/Down Arrow - Footer Toggle */}
              <button
                className="storybook-nav-arrow storybook-nav-arrow-down"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  // Dispatch custom event to toggle footer
                  const event = new CustomEvent('toggleFooter', {
                    bubbles: true,
                    cancelable: true,
                  });
                  window.dispatchEvent(event);
                  // Also try document
                  document.dispatchEvent(event);
                }}
                aria-label={isMobile ? "Toggle footer (Swipe Up)" : "Toggle footer (Down Arrow Key)"}
                type="button"
                title={isMobile ? "Toggle footer (Swipe ↑)" : "Toggle footer (↓)"}
              >
                {isMobile ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
              </button>
            </div>

            {/* Page Counter */}
            <div className="storybook-counter">
              Page {currentPage + 1} of {pages.length}
            </div>
          </div>

          {/* Next Corner - Always render to maintain centering */}
          <button
            className={`storybook-corner storybook-corner-next ${!showNextButton ? 'hidden' : ''}`}
            onClick={nextPage}
            aria-label="Next page"
            disabled={isTurning || !showNextButton}
            type="button"
          >
            <img 
              src={isTurning && direction === 'next' ? rightCornerAnimated : rightCornerStill} 
              alt="Next page"
              className="corner-image"
            />
          </button>
        </div>
      </div>
    </section>
  );
};

export default StorybookHero;

