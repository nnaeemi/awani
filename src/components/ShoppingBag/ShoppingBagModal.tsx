// =============================================================================
// SHOPPING BAG MODAL COMPONENT
// =============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { X, Plus, Minus, Trash2, ShoppingBag } from 'lucide-react';
import { useShoppingBag } from '@/contexts/ShoppingBagContext';
import { Button } from '@/components/Button';
import { CheckoutError, startCheckout } from '@/services/payment';
import { useToast } from '@/contexts/ToastContext';
import './ShoppingBagModal.scss';
import { Picture } from '@/components/ui/Picture';
import { BAG_LIMIT_NOTE, canAddOne } from '@/services/bagLimits';

export const ShoppingBagModal: React.FC = () => {
  const { bag, isOpen, closeBag, removeItem, updateQuantity } = useShoppingBag();
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  // Blocks a second checkout before React has re-rendered the disabled button.
  const checkoutStarted = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const toast = useToast();

  // Coming back from Stripe with the browser's Back button can restore this
  // page exactly as it was left, with Checkout still showing "Processing...".
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        checkoutStarted.current = false;
        setIsCheckingOut(false);
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  // While open: focus starts on Close, Escape closes, and focus returns to
  // whatever opened the bag.
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeBag();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [isOpen, closeBag]);

  if (!isOpen) return null;

  const handleCheckout = async () => {
    if (checkoutStarted.current) return;
    if (bag.items.length === 0) {
      toast.error('Your shopping bag is empty');
      return;
    }

    checkoutStarted.current = true;
    setIsCheckingOut(true);

    try {
      // The bag is cleared on the thank-you page, so a canceled checkout
      // comes back to the same bag.
      window.location.href = await startCheckout(bag.items);
    } catch (error) {
      toast.error(error instanceof CheckoutError ? error.message : "Checkout isn't available right now. Please try again in a few minutes.");
      checkoutStarted.current = false;
      setIsCheckingOut(false);
    }
  };

  const handleRemoveItem = (itemId: string) => {
    removeItem(itemId);
    toast.success('Item removed from bag');
  };

  const handleQuantityChange = (itemId: string, currentQuantity: number, delta: number) => {
    const newQuantity = Math.max(1, currentQuantity + delta);
    updateQuantity(itemId, newQuantity);
  };

  return (
    <div className="shopping-bag-modal-overlay" onClick={closeBag}>
      <div
        className="shopping-bag-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shopping-bag-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title">
            <ShoppingBag size={24} aria-hidden="true" />
            <h2 id="shopping-bag-title">Shopping Bag</h2>
            {bag.totalItems > 0 && (
              <span className="item-count">({bag.totalItems} item{bag.totalItems !== 1 ? 's' : ''})</span>
            )}
          </div>
          <button
            ref={closeButton}
            className="modal-close"
            onClick={closeBag}
            aria-label="Close shopping bag"
            type="button"
          >
            <X size={24} />
          </button>
        </div>

        <div className="modal-content">
          {bag.items.length === 0 ? (
            <div className="empty-bag">
              <ShoppingBag size={64} className="empty-icon" aria-hidden="true" />
              <h3>Your bag is empty</h3>
              <p>Add items from our catalog to get started</p>
              <Button variant="primary" onClick={closeBag}>
                Continue Shopping
              </Button>
            </div>
          ) : (
            <>
              <div className="bag-items">
                {bag.items.map((item) => {
                  const pieceName = `${item.categoryName}, ${item.productName}`;
                  const atLimit = !canAddOne(bag, item);
                  return (
                  <div key={item.id} className="bag-item">
                    <div className="item-image">
                      <Picture src={item.image} sizes="100px" alt={pieceName} loading="lazy" />
                    </div>
                    <div className="item-details">
                      <div className="item-header">
                        <h3 className="item-name">{item.categoryName}</h3>
                        <button
                          className="item-remove"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Remove ${pieceName}`}
                          type="button"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                      <p className="item-product">{item.productName}</p>
                      {item.size && (
                        <p className="item-size">Size: {item.size}</p>
                      )}
                      <div className="item-footer">
                        <div className="quantity-controls">
                          <button
                            className="quantity-btn"
                            onClick={() => handleQuantityChange(item.id, item.quantity, -1)}
                            aria-label={`One fewer ${pieceName}`}
                            disabled={item.quantity <= 1}
                            type="button"
                          >
                            <Minus size={16} />
                          </button>
                          <span className="quantity-value" aria-live="polite" aria-label={`Quantity ${item.quantity}`}>{item.quantity}</span>
                          <button
                            className="quantity-btn"
                            onClick={() => handleQuantityChange(item.id, item.quantity, 1)}
                            aria-label={`One more ${pieceName}`}
                            disabled={atLimit}
                            title={atLimit ? BAG_LIMIT_NOTE : undefined}
                            type="button"
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                        <span className="item-price">{item.priceDisplay}</span>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
              {bag.items.some((item) => !canAddOne(bag, item)) && (
                <p className="bag-limit-note" role="note">{BAG_LIMIT_NOTE}</p>
              )}

              <div className="bag-summary">
                <div className="summary-row">
                  <span>Subtotal</span>
                  <span>{bag.totalAmountDisplay}</span>
                </div>
                <div className="summary-row total">
                  <span>Total</span>
                  <span>{bag.totalAmountDisplay}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {bag.items.length > 0 && (
          <div className="modal-footer">
            <Button
              variant="primary"
              size="lg"
              onClick={handleCheckout}
              loading={isCheckingOut}
              disabled={isCheckingOut}
              className="checkout-button"
            >
              {isCheckingOut ? 'Processing...' : `Checkout ${bag.totalAmountDisplay}`}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ShoppingBagModal;

