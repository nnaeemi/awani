// =============================================================================
// THE WOVEN BOOK (prototype route: /book/a, /book/b, /book/c)
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useParams } from 'react-router-dom';
import { useShoppingBag } from '@/contexts/ShoppingBagContext';
import { Book, type BookHandle } from './Book';
import { BookUiContext, type BookUi } from './BookContext';
import { buildSinglePages, buildSpreads, FAQ, FAQ_NEEDS_REVIEW, type PageEntry } from './bookData';
import { DIRECTIONS, getDirection, type BookSettings } from './directions';
import { renderPage } from './pages';
import type { LeafKeys } from './turners';
import { TuningPanel } from './TuningPanel';
import './woven-book.scss';

const FOLIO_H = 56;

function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.visualViewport?.height ?? window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setVp(read()));
    };
    window.addEventListener('resize', on);
    window.visualViewport?.addEventListener('resize', on);
    // Re-read once after mount: the first read can come before the final size.
    on();
    const late = window.setTimeout(on, 300);
    return () => {
      window.clearTimeout(late);
      window.removeEventListener('resize', on);
      window.visualViewport?.removeEventListener('resize', on);
    };
  }, []);
  return vp;
}

function useReducedMotion() {
  const q = '(prefers-reduced-motion: reduce)';
  const [rm, setRm] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setRm(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return rm;
}

function loadSettings(id: string, base: BookSettings): BookSettings {
  try {
    const raw = localStorage.getItem(`woven-book-tuning-${id}`);
    if (raw) return { ...base, ...JSON.parse(raw), paper: { ...base.paper, ...JSON.parse(raw).paper } };
  } catch {
    // Ignore unreadable tuning.
  }
  return base;
}

export default function WovenBook() {
  const { direction: dirParam } = useParams();
  const direction = getDirection(dirParam);
  const [settings, setSettings] = useState<BookSettings>(() => loadSettings(direction.id, direction.settings));
  useEffect(() => setSettings(loadSettings(direction.id, direction.settings)), [direction]);
  const saveSettings = (s: BookSettings) => {
    setSettings(s);
    try {
      localStorage.setItem(`woven-book-tuning-${direction.id}`, JSON.stringify(s));
    } catch {
      // Private mode: tuning just won't persist.
    }
  };
  const resetSettings = () => {
    localStorage.removeItem(`woven-book-tuning-${direction.id}`);
    setSettings(direction.settings);
  };

  const vp = useViewport();
  const reducedMotion = useReducedMotion();
  const desktop = vp.w >= 900 && vp.w > vp.h;
  const spread = desktop && settings.desktop === 'spread';

  // Page size.
  const geometry = useMemo(() => {
    if (!desktop) return { W: vp.w, H: Math.max(320, vp.h - FOLIO_H), spread: false };
    const availW = vp.w - 96;
    const availH = vp.h - FOLIO_H - 40;
    if (spread) {
      const H = Math.floor(Math.min(availH, availW / 2 / 0.7));
      return { W: Math.floor(H * 0.7), H, spread: true };
    }
    const H = Math.floor(Math.min(availH, availW / 1.45));
    return { W: Math.floor(H * 1.45), H, spread: false };
  }, [desktop, spread, vp.w, vp.h]);

  // Leaves and their pages.
  const { leaves, entries } = useMemo(() => {
    if (spread) {
      const spreads = buildSpreads();
      const entries: (PageEntry & { side: 'left' | 'right' })[] = [];
      const leaves: LeafKeys[] = spreads.map(([l, r]) => {
        if (l) entries.push({ ...l, side: 'left' });
        if (r) entries.push({ ...r, side: 'right' });
        return { left: l?.key ?? null, right: r?.key ?? null };
      });
      return { leaves, entries };
    }
    const singles = buildSinglePages();
    return {
      leaves: singles.map((e): LeafKeys => ({ right: e.key })),
      entries: singles.map((e) => ({ ...e, side: 'single' as const })),
    };
  }, [spread]);

  const pages = useMemo(() => {
    const map: Record<string, React.ReactNode> = {};
    for (const e of entries) map[e.key] = renderPage(e.key, e.page, e.side);
    return map;
  }, [entries]);

  const labelOf = useCallback(
    (i: number) => {
      const leaf = leaves[i];
      const keys = [leaf?.left, leaf?.right].filter(Boolean) as string[];
      return keys.map((k) => entries.find((e) => e.key === k)?.label).filter(Boolean).join(' and ');
    },
    [leaves, entries],
  );

  const findLeaf = useCallback(
    (key: string) => leaves.findIndex((l) => [l.left, l.right].some((k) => k && (k === key || k.startsWith(`${key}-`)))),
    [leaves],
  );

  // Where the reader is. Kept as a page key so it survives a layout change.
  const currentKey = useRef<string>(decodeURIComponent(window.location.hash.slice(1)) || 'cover');
  const initialIndex = Math.max(0, findLeaf(currentKey.current));
  const [index, setIndex] = useState(initialIndex);
  const bookRef = useRef<BookHandle>(null);

  const [openFlap, setOpenFlap] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<null | 'questions' | 'contents'>(null);
  const [tuning, setTuning] = useState(false);
  const [variants, setVariants] = useState<Record<string, number>>({});
  const [announce, setAnnounce] = useState('');

  const onIndexChange = useCallback(
    (i: number) => {
      setIndex(i);
      setOpenFlap(null);
      const leaf = leaves[i];
      const key = (leaf?.right ?? leaf?.left) as string;
      if (key) {
        currentKey.current = key.replace(/-(photo|details)$/, '');
        window.history.replaceState(null, '', `#${currentKey.current}`);
      }
      setAnnounce(`Page ${i + 1} of ${leaves.length}. ${labelOf(i)}`);
    },
    [leaves, labelOf],
  );

  const goToPage = useCallback(
    (key: string) => {
      const i = findLeaf(key);
      if (i >= 0) {
        setOpenFlap(null);
        setDrawer(null);
        // Let the flap fold away before turning.
        window.setTimeout(() => bookRef.current?.goTo(i), 0);
      }
    },
    [findLeaf],
  );

  // Escape closes whatever is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (tuning) setTuning(false);
      else if (drawer) setDrawer(null);
      else if (openFlap) setOpenFlap(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tuning, drawer, openFlap]);

  // One small demonstration turn on the cover, so the first swipe is obvious.
  const nudged = useRef(false);
  useEffect(() => {
    if (!settings.nudge || reducedMotion || nudged.current || index !== 0) return;
    const id = window.setTimeout(() => {
      nudged.current = true;
      bookRef.current?.nudge();
    }, 1600);
    return () => window.clearTimeout(id);
  }, [settings.nudge, reducedMotion, index]);
  useEffect(() => {
    if (index > 0) nudged.current = true;
  }, [index]);

  const ui: BookUi = useMemo(
    () => ({
      settings,
      openFlap,
      setOpenFlap,
      variants,
      setVariant: (sku, i) => setVariants((v) => ({ ...v, [sku]: i })),
      goToPage,
      spread,
      reducedMotion,
    }),
    [settings, openFlap, variants, goToPage, spread, reducedMotion],
  );

  const { bag } = useShoppingBag();
  const last = leaves.length - 1;
  const turn = reducedMotion ? 'crossfade' : settings.turn;
  const speed = reducedMotion ? 260 : settings.speed;

  const rootStyle = {
    '--grain': settings.paper.grain,
    '--creases': settings.paper.creases,
    '--edges': settings.paper.edges,
    '--gutter': settings.paper.gutter,
    '--flap-ms': `${Math.round(settings.speed * 0.9)}ms`,
    '--page-w': `${geometry.W}px`,
    '--page-h': `${geometry.H}px`,
  } as CSSProperties;

  const remaining = last - index;

  return (
    <BookUiContext.Provider value={ui}>
      <Helmet>
        <title>The Woven Book, direction {direction.id.toUpperCase()} (prototype) | AWANI</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
      </Helmet>
      <div
        className={`wb-root wb-fonts--${settings.fonts} wb-dir--${direction.id}${desktop ? ' is-desktop' : ' is-phone'}${reducedMotion ? ' is-reduced' : ''}`}
        style={rootStyle}
      >
        <div className="wb-desk">
          <div className="wb-book-wrap" style={{ width: geometry.spread ? geometry.W * 2 : geometry.W, height: geometry.H }}>
            <Book
              ref={bookRef}
              leaves={leaves}
              pages={pages}
              geometry={geometry}
              turn={turn}
              speed={speed}
              locked={!!openFlap || !!drawer || tuning}
              initialIndex={initialIndex}
              onIndexChange={onIndexChange}
              label={`AWANI, the woven book. Page ${index + 1} of ${leaves.length}`}
            />

            {/* Hints that the book turns. Each one is also a button. */}
            {remaining > 0 && !openFlap && settings.hint === 'peek' && (
              <div className="wb-peek" aria-hidden style={{ '--edges-n': Math.min(remaining, 6) } as CSSProperties}>
                {Array.from({ length: Math.min(remaining, 6) }, (_, i) => (
                  <span key={i} />
                ))}
              </div>
            )}
            {remaining > 0 && !openFlap && settings.hint === 'ribbon' && (
              <button type="button" className="wb-ribbon" onClick={() => bookRef.current?.next()} aria-label="Next page">
                <span />
              </button>
            )}
            {remaining > 0 && !openFlap && settings.hint === 'tab' && (
              <button type="button" className="wb-pulltab" onClick={() => bookRef.current?.next()} aria-label="Next page">
                <span>Turn</span>
              </button>
            )}
            {index === 0 && (
              <p className="wb-open-cue" aria-hidden>
                {desktop ? 'Click the edge or press the right arrow to open' : 'Swipe to open the book'}
              </p>
            )}
          </div>
        </div>

        <nav className="wb-folio" aria-label="Book">
          <button type="button" className="wb-folio-btn" onClick={() => setDrawer('questions')}>
            Questions
          </button>
          <div className="wb-folio-center">
            <button type="button" className="wb-folio-arrow" onClick={() => bookRef.current?.prev()} disabled={index === 0} aria-label="Previous page">
              ‹
            </button>
            <button type="button" className="wb-folio-count" onClick={() => setDrawer('contents')} aria-label={`Contents. Page ${index + 1} of ${leaves.length}`}>
              {index + 1} <span>of</span> {leaves.length}
            </button>
            <button type="button" className="wb-folio-arrow" onClick={() => bookRef.current?.next()} disabled={index === last} aria-label="Next page">
              ›
            </button>
          </div>
          <button type="button" className="wb-folio-btn" onClick={() => goToPage('order')}>
            Order card{bag.totalItems > 0 ? ` (${bag.totalItems})` : ''}
          </button>
        </nav>

        <p className="wb-sr" aria-live="polite">
          {announce}
        </p>

        <button type="button" className="wb-tune-btn" onClick={() => setTuning(true)}>
          Prototype {direction.id.toUpperCase()} · Tune
        </button>

        {drawer && (
          <div className="wb-drawer-backdrop" onClick={() => setDrawer(null)}>
            <div
              className="wb-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={drawer === 'questions' ? 'Questions' : 'Contents'}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="wb-drawer-head">
                <h2>{drawer === 'questions' ? 'Questions' : 'Contents'}</h2>
                <button type="button" className="wb-link" onClick={() => setDrawer(null)} autoFocus>
                  Close
                </button>
              </div>
              {drawer === 'contents' ? (
                <ol className="wb-toc">
                  {leaves.map((_, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        aria-current={i === index ? 'page' : undefined}
                        onClick={() => {
                          setDrawer(null);
                          window.setTimeout(() => bookRef.current?.goTo(i), 0);
                        }}
                      >
                        <span>{i + 1}</span> {labelOf(i)}
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <>
                  {FAQ.map((f) => (
                    <details key={f.question} className="wb-faq">
                      <summary>{f.question}</summary>
                      <p>{f.answer}</p>
                      {FAQ_NEEDS_REVIEW.includes(f.question) && (
                        <p className="wb-placeholder">For Neema: this answer is out of date and needs your words.</p>
                      )}
                    </details>
                  ))}
                  <p className="wb-drawer-links">
                    <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link>
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {tuning && (
          <TuningPanel
            direction={direction}
            directions={DIRECTIONS}
            settings={settings}
            onChange={saveSettings}
            onReset={resetSettings}
            onClose={() => setTuning(false)}
          />
        )}
      </div>
    </BookUiContext.Provider>
  );
}
