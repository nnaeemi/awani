// =============================================================================
// THE WOVEN BOOK: PAGES (prototype)
// =============================================================================

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useShoppingBag } from '@/contexts/ShoppingBagContext';
import { CATALOG, formatPrice } from '@/data/catalog';
import type { Product } from '@/types/products';
import { CARE, COVER, LETTER, NEXT_CHAPTER, ORDER, STORY, type BookPage, type Chapter } from './bookData';
import { useBookUi } from './BookContext';
import { FlapPanel, TriFold } from './Flap';

export type PageSide = 'single' | 'left' | 'right';

const tidy = (text: string) => text.replace(/\s*—\s*/g, ', ').replace(/(\d)-(\d)/g, '$1 to $2');

function Paper({ side, className = '', children, plain }: { side: PageSide; className?: string; children: ReactNode; plain?: boolean }) {
  return (
    <div className={`wb-page wb-page--${side} ${className}`}>
      <div className="wb-page-inner">{children}</div>
      <div className={`wb-paper${plain ? ' wb-paper--plain' : ''}`} aria-hidden />
    </div>
  );
}

function Folio({ children }: { children: ReactNode }) {
  return <p className="wb-folio-mark">{children}</p>;
}

// -----------------------------------------------------------------------------

function CoverPage({ side }: { side: PageSide }) {
  const meta = (COVER.metadata ?? {}) as { image?: string; logo?: string };
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    // Some phones need a nudge to start a muted inline video.
    videoRef.current?.play().catch(() => undefined);
  }, []);
  return (
    <Paper side={side} className="wb-cover" plain>
      <video
        ref={videoRef}
        className="wb-cover-video"
        src={meta.image ?? '/images/hero2.mp4'}
        poster="/images/hero1.jpg"
        autoPlay
        muted
        loop
        playsInline
        aria-hidden
      />
      <div className="wb-cover-veil" />
      <div className="wb-cover-content">
        {meta.logo && <img className="wb-cover-logo" src={meta.logo} alt="AWANI" />}
        <h1 className="wb-cover-title">{COVER.title}</h1>
        <p className="wb-cover-text">{COVER.content}</p>
      </div>
    </Paper>
  );
}

function Endpaper({ side }: { side: PageSide }) {
  return (
    <Paper side={side} className="wb-endpaper">
      <div className="wb-endpaper-weave" />
      <img className="wb-endpaper-logo" src="/images/logo.png" alt="" />
    </Paper>
  );
}

function StoryPage({ side, part }: { side: PageSide; part: 1 | 2 }) {
  return (
    <Paper side={side} className="wb-text-page">
      {part === 1 ? (
        <>
          <h2 className="wb-h">{STORY.heading}</h2>
          <p className="wb-lede">{STORY.opening}</p>
          {STORY.paragraphs.map((p) => (
            <p key={p.slice(0, 20)}>{p}</p>
          ))}
        </>
      ) : (
        <>
          <h2 className="wb-h">{STORY.intentionHeading}</h2>
          <p>{STORY.intention}</p>
          <p className="wb-closing">{STORY.closing}</p>
        </>
      )}
      <Folio>{part === 1 ? 'i' : 'ii'}</Folio>
    </Paper>
  );
}

function ChapterContents({ chapter }: { chapter: Chapter }) {
  const ui = useBookUi();
  return (
    <ol className="wb-contents">
      {chapter.garments.map((g) => {
        const name = CATALOG.find((p) => p.sku === g.sku)?.name ?? g.sku;
        return (
          <li key={g.sku}>
            <button type="button" onClick={() => ui.goToPage(`${chapter.id}-${g.sku}`)}>
              <span className="wb-contents-plate">Plate {g.plate}</span>
              <span className="wb-contents-name">{name}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ChapterPage({ side, chapter, part }: { side: PageSide; chapter: Chapter; part?: 'contents' | 'epigraph' }) {
  const showContents = part !== 'epigraph';
  const showEpigraph = part !== 'contents';
  return (
    <Paper side={side} className="wb-chapter">
      <p className="wb-kicker">Chapter {chapter.number}</p>
      {chapter.title && <h2 className="wb-h">{chapter.title}</h2>}
      {showEpigraph && <p className="wb-epigraph">{chapter.epigraph}</p>}
      {showContents && <ChapterContents chapter={chapter} />}
    </Paper>
  );
}

// -----------------------------------------------------------------------------
// Garments

function Photo({ src, alt, plate }: { src: string; alt: string; plate: string }) {
  const { settings } = useBookUi();
  return (
    <figure className={`wb-photo wb-photo--${settings.photo}`}>
      <img src={src} alt={alt} decoding="async" draggable={false} />
      {settings.photo === 'tucked' && (
        <>
          <span className="wb-corner wb-corner--tl" />
          <span className="wb-corner wb-corner--tr" />
          <span className="wb-corner wb-corner--bl" />
          <span className="wb-corner wb-corner--br" />
        </>
      )}
      {settings.photo === 'plate' && <figcaption>Plate {plate}</figcaption>}
    </figure>
  );
}

function Options({ product }: { product: Product }) {
  const ui = useBookUi();
  const chosen = ui.variants[product.sku] ?? 0;
  return (
    <fieldset className="wb-options">
      <legend>Choose your piece</legend>
      <p className="wb-small">Each one is one of a kind.</p>
      <div className="wb-options-row">
        {product.variants.map((v, i) => (
          <label key={v.sku} className={`wb-option${i === chosen ? ' is-chosen' : ''}`}>
            <input
              type="radio"
              name={`option-${product.sku}`}
              checked={i === chosen}
              onChange={() => ui.setVariant(product.sku, i)}
            />
            <img src={v.image} alt="" />
            <span>Option {i + 1}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Facts({ product }: { product: Product }) {
  const ui = useBookUi();
  return (
    <div className="wb-facts">
      <dl>
        <div>
          <dt>Size</dt>
          <dd>{product.sizes.map(tidy).join(', ')}</dd>
        </div>
        {product.metadata?.material && (
          <div>
            <dt>Made of</dt>
            <dd>
              {product.metadata.material}
              {product.metadata.origin ? `, ${product.metadata.origin}` : ''}
            </dd>
          </div>
        )}
        <div>
          <dt>Care</dt>
          <dd>
            {CARE.short}{' '}
            <button type="button" className="wb-link" onClick={() => ui.goToPage('care-1')}>
              Full care
            </button>
          </dd>
        </div>
      </dl>
    </div>
  );
}

function Buy({ product }: { product: Product }) {
  const ui = useBookUi();
  const { addItem } = useShoppingBag();
  const [added, setAdded] = useState(false);
  const chosen = ui.variants[product.sku] ?? 0;
  const v = product.variants[chosen];
  const add = () => {
    addItem({
      categoryName: product.name,
      productName: v.variantName.replace(' - ', ', '),
      image: v.image,
      price: v.price,
      priceDisplay: formatPrice(v.price),
      size: product.sizes[0],
      description: tidy(product.description),
      sku: v.sku,
    });
    setAdded(true);
  };
  return (
    <div className="wb-buy">
      <p className="wb-buy-price">
        {formatPrice(v.price)} <span className="wb-small">Shipping included</span>
      </p>
      <button type="button" className="wb-button" onClick={add}>
        Add option {chosen + 1} to your order card
      </button>
      <p className="wb-small wb-buy-status" role="status">
        {added ? 'Added. It is waiting on your order card.' : ''}
      </p>
    </div>
  );
}

function DetailsSections(product: Product): [ReactNode, ReactNode, ReactNode] {
  return [<Options key="o" product={product} />, <Facts key="f" product={product} />, <Buy key="b" product={product} />];
}

interface GarmentProps {
  side: PageSide;
  pageKey: string;
  product: Product;
  plate: string;
  caption: string;
  view: 'photo' | 'details' | 'both';
}

function GarmentPage({ side, pageKey, product, plate, caption, view }: GarmentProps) {
  const ui = useBookUi();
  const chosen = ui.variants[product.sku] ?? 0;
  const image = product.variants[chosen]?.image ?? product.montageImage;
  const price = formatPrice(product.variants[0].price);
  const open = ui.openFlap === pageKey;
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) toggleRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  const sections = DetailsSections(product);
  const label = `${product.name} details`;

  if (view === 'details') {
    // Desktop spread: the details sit open on the right-hand page.
    return (
      <Paper side={side} className="wb-details-page">
        <p className="wb-kicker">Plate {plate}</p>
        <h2 className="wb-h">{product.name}</h2>
        <p className="wb-caption-text">{caption}</p>
        <p className="wb-body-small">{tidy(product.description)}</p>
        {sections}
      </Paper>
    );
  }

  const heading = (
    <div className="wb-garment-caption">
      {ui.settings.photo !== 'plate' && <p className="wb-kicker">Plate {plate}</p>}
      <h2 className="wb-garment-name">{product.name}</h2>
      <p className="wb-price">{price}</p>
      {view === 'both' && <p className="wb-caption-text">{caption}</p>}
      {view === 'both' && (
        <button
          ref={toggleRef}
          type="button"
          className="wb-unfold"
          aria-expanded={open}
          onClick={() => ui.setOpenFlap(open ? null : pageKey)}
        >
          <span className="wb-unfold-icon" aria-hidden />
          {open ? 'Fold away' : 'Unfold the details'}
        </button>
      )}
    </div>
  );

  if (view === 'photo') {
    return (
      <Paper side={side} className={`wb-garment wb-garment--photo-only wb-garment--${ui.settings.photo}`}>
        <div className="wb-garment-photo">
          <Photo src={image} alt={`${product.name}, option ${chosen + 1}`} plate={plate} />
        </div>
        {heading}
      </Paper>
    );
  }

  const flap = ui.settings.flap;
  return (
    <Paper side={side} className={`wb-garment wb-garment--${ui.settings.photo} wb-garment--flap-${flap}${open ? ' has-open-flap' : ''}`}>
      <div className="wb-garment-photo">
        {flap === 'tri-fold' ? (
          <TriFold
            open={open}
            image={image}
            alt={`${product.name}, option ${chosen + 1}`}
            label={label}
            onOpen={() => ui.setOpenFlap(pageKey)}
            onClose={() => ui.setOpenFlap(null)}
            sections={sections}
          />
        ) : (
          <Photo src={image} alt={`${product.name}, option ${chosen + 1}`} plate={plate} />
        )}
        {flap === 'tri-fold' && ui.settings.photo === 'tucked' && (
          <span className="wb-trifold-corners" aria-hidden>
            <span className="wb-corner wb-corner--tl" />
            <span className="wb-corner wb-corner--tr" />
            <span className="wb-corner wb-corner--bl" />
            <span className="wb-corner wb-corner--br" />
          </span>
        )}
      </div>
      {heading}
      {flap === 'gatefold' && (
        <button
          type="button"
          className={`wb-gatefold-tab${open ? ' is-open' : ''}`}
          aria-hidden
          tabIndex={-1}
          onClick={() => ui.setOpenFlap(open ? null : pageKey)}
        >
          <span>Unfold</span>
        </button>
      )}
      {flap !== 'tri-fold' && (
        <FlapPanel kind={flap} open={open} label={label} onClose={() => ui.setOpenFlap(null)} sections={sections} />
      )}
    </Paper>
  );
}

// -----------------------------------------------------------------------------

function CarePage({ side, part }: { side: PageSide; part: 1 | 2 }) {
  return (
    <Paper side={side} className="wb-text-page wb-care">
      {part === 1 ? (
        <>
          <h2 className="wb-h">{CARE.heading}</h2>
          <div className="wb-care-warning">
            <p className="wb-care-warning-title">{CARE.warningTitle}</p>
            <p>{CARE.warning}</p>
          </div>
          <p className="wb-body-small">{CARE.warningNote}</p>
          <h3 className="wb-h3">Washing</h3>
          <ol>
            {CARE.washing.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <h3 className="wb-h3">Drying</h3>
          <ol>
            {CARE.drying.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h3 className="wb-h3">{CARE.rememberHeading}</h3>
          <p className="wb-closing">{CARE.remember}</p>
        </>
      )}
    </Paper>
  );
}

function LetterPage({ side }: { side: PageSide }) {
  const [sent, setSent] = useState(false);
  return (
    <Paper side={side} className="wb-text-page wb-letter">
      <h2 className="wb-h">{LETTER.heading}</h2>
      <p>{LETTER.text}</p>
      <form
        className="wb-form"
        onSubmit={(e) => {
          e.preventDefault();
          setSent(true);
        }}
      >
        <label>
          Your name
          <input name="name" autoComplete="name" />
        </label>
        <label>
          Your email
          <input name="email" type="email" autoComplete="email" />
        </label>
        <label>
          Your letter
          <textarea name="message" rows={4} />
        </label>
        <button type="submit" className="wb-button">
          Send
        </button>
        <p className="wb-small" role="status">
          {sent ? 'Prototype: letters are not sent yet.' : ''}
        </p>
      </form>
    </Paper>
  );
}

function NextChapterPage({ side }: { side: PageSide }) {
  const [done, setDone] = useState(false);
  return (
    <Paper side={side} className="wb-text-page wb-next">
      <p className="wb-kicker">To be continued</p>
      <h2 className="wb-h">{NEXT_CHAPTER.heading}</h2>
      <p>{NEXT_CHAPTER.text}</p>
      <form
        className="wb-form wb-form--inline"
        onSubmit={(e) => {
          e.preventDefault();
          setDone(true);
        }}
      >
        <label>
          Your email
          <input name="email" type="email" autoComplete="email" />
        </label>
        <button type="submit" className="wb-button">
          Write to me
        </button>
        <p className="wb-small" role="status">
          {done ? 'Thank you. (Prototype: not saved yet.)' : ''}
        </p>
      </form>
    </Paper>
  );
}

function OrderPage({ side }: { side: PageSide }) {
  const { bag, removeItem } = useShoppingBag();
  return (
    <Paper side={side} className="wb-text-page wb-order">
      <h2 className="wb-h">{ORDER.heading}</h2>
      {bag.items.length === 0 ? (
        <p className="wb-body-small">Nothing on your card yet. Unfold any garment to add it.</p>
      ) : (
        <ul className="wb-order-items">
          {bag.items.map((item) => (
            <li key={item.id}>
              <img src={item.image} alt="" />
              <div>
                <p className="wb-order-name">{item.productName}</p>
                <p className="wb-small">
                  {item.size}
                  {item.quantity > 1 ? `, ${item.quantity} pieces` : ''}
                </p>
              </div>
              <p className="wb-order-price">{item.priceDisplay}</p>
              <button type="button" className="wb-link" onClick={() => removeItem(item.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="wb-order-total">
        <span>Total</span> <span>{bag.totalAmountDisplay}</span>
      </p>
      <p className="wb-small">{ORDER.shippingNote}</p>
      <p className="wb-small">{CARE.short}</p>
      <p className="wb-placeholder">{ORDER.preorderPlaceholder}</p>
      <button type="button" className="wb-button" disabled>
        Checkout
      </button>
      <p className="wb-small">Prototype: payment is not connected.</p>
    </Paper>
  );
}

// -----------------------------------------------------------------------------

export function renderPage(key: string, page: BookPage, side: PageSide): ReactNode {
  switch (page.kind) {
    case 'cover':
      return <CoverPage side={side} />;
    case 'endpaper':
      return <Endpaper side={side} />;
    case 'story':
      return <StoryPage side={side} part={page.part} />;
    case 'chapter':
      return <ChapterPage side={side} chapter={page.chapter} part={page.part} />;
    case 'garment':
      return (
        <GarmentPage
          side={side}
          pageKey={key}
          product={page.product}
          plate={page.plate}
          caption={page.caption}
          view={page.view}
        />
      );
    case 'care':
      return <CarePage side={side} part={page.part} />;
    case 'letter':
      return <LetterPage side={side} />;
    case 'next-chapter':
      return <NextChapterPage side={side} />;
    case 'order':
      return <OrderPage side={side} />;
  }
}
