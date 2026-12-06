import type { ImgHTMLAttributes } from 'react';
import { IMAGES } from '@/data/images.generated';

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'sizes'> & {
  /** The original image, e.g. "/images/kimono1.jpg". */
  src: string;
  /** How wide the image shows, for the browser to pick a size, e.g. "(max-width: 768px) 100vw, 480px". */
  sizes: string;
};

/**
 * An <img> that offers the smaller WebP copies made by `npm run images`, with
 * the original as the fallback. Looks exactly like the plain <img> it replaces.
 * Images without copies (or from elsewhere) render as a plain <img>.
 */
export function Picture({ src, sizes, alt = '', ...img }: Props) {
  const info = IMAGES[src];
  if (!info) return <img src={src} alt={alt} {...img} />;
  const name = src.replace(/^\/images\//, '').replace(/\.[a-z]+$/i, '');
  // WebP for the smaller sizes; the original is the largest choice.
  const srcSet = [...info.widths.map((w) => `/images/opt/${name}-${w}.webp ${w}w`), `${src} ${info.width}w`].join(', ');
  return (
    <picture>
      <source type="image/webp" srcSet={srcSet} sizes={sizes} />
      <img src={src} alt={alt} width={info.width} height={info.height} {...img} />
    </picture>
  );
}
