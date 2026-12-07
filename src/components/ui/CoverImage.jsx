import { useState } from 'react';
import { coverPosition, coverSrc, coverSrcSet, hasCover } from '../../utils/media';

/**
 * Obálka výletu jako <img> pro karty a miniatury: srcset (1200/2400 px),
 * výřez podle bodu zaostření, líné načítání a tlumený skeleton, dokud
 * fotka nedorazí. Bez obálky nevykreslí nic — rodič ukáže svůj fallback.
 */
const CoverImage = ({ trip, sizes = '400px', className = '', imgClassName = '', eager = false }) => {
  const src = coverSrc(trip, 'small');
  const [loadedSrc, setLoadedSrc] = useState(null);
  if (!hasCover(trip)) return null;
  const loaded = loadedSrc === src;
  return (
    <span className={`block overflow-hidden bg-subtle ${loaded ? '' : 'animate-pulse'} ${className}`}>
      <img
        src={src}
        srcSet={coverSrcSet(trip)}
        sizes={sizes}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        onLoad={() => setLoadedSrc(src)}
        className={`w-full h-full object-cover transition-opacity duration-500 motion-reduce:transition-none ${loaded ? 'opacity-100' : 'opacity-0'} ${imgClassName}`}
        style={{ objectPosition: coverPosition(trip) }}
      />
    </span>
  );
};

export default CoverImage;
