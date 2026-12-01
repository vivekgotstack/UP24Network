import Image from 'next/image';
import type { CSSProperties } from 'react';
import { brand } from '@/lib/brand';

const shineMask = { '--wordmark-mask': `url("${brand.logoPath}")` } as CSSProperties;

export function BrandLogo({ eager = false, shine = false }: { eager?: boolean; shine?: boolean }) {
  return (
    <span
      className={shine ? 'brand-wordmark brand-wordmark-shine' : 'brand-wordmark'}
      style={shine ? shineMask : undefined}
    >
      <Image
        src={brand.logoPath}
        width={1554}
        height={462}
        alt=""
        unoptimized
        loading={eager ? 'eager' : 'lazy'}
      />
    </span>
  );
}
