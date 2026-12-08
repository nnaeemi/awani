// =============================================================================
// SHOPPING BAG TYPES
// =============================================================================

export interface ShoppingBagItem {
  id: string; // Unique ID for this item instance
  categoryName: string; // e.g., "Poncho", "Kimono"
  productName: string; // Specific product name or identifier
  image: string; // Product image URL
  price: number; // Price in cents
  priceDisplay: string; // Display price e.g., "$198"
  size: string; // Selected size
  quantity: number; // Quantity of this item
  description?: string; // Product description
  categoryDescription?: string; // Category description
  sku?: string; // Product SKU (e.g., "AWANI-PONCHO" made to order, "AWANI-PANTS-V1" by option)
  garmentColor?: string; // Made to order only
  weaveColor?: string; // Made to order only
  addedAt: number; // Timestamp when added
}

export interface ShoppingBag {
  items: ShoppingBagItem[];
  totalItems: number; // Total quantity of all items
  totalAmount: number; // Total price in cents
  totalAmountDisplay: string; // Display total e.g., "$396"
  updatedAt: number; // Last update timestamp
}

export interface ShoppingBagContextValue {
  bag: ShoppingBag;
  addItem: (item: Omit<ShoppingBagItem, 'id' | 'quantity' | 'addedAt'>) => void;
  removeItem: (itemId: string) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  clearBag: () => void;
  isOpen: boolean;
  openBag: () => void;
  closeBag: () => void;
  toggleBag: () => void;
}

