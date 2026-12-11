'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';

const illustrations = '/illustrations/products/';

function exampleImage(name: string, category: string) {
  if (/pisang/i.test(name)) return illustrations + 'pisang-aroma.webp';
  if (/martabak/i.test(name)) return illustrations + 'martabak-keju.webp';
  if (/kopi|coffee/i.test(name + ' ' + category)) return illustrations + 'kopi-es.webp';
  if (/kue|jajan|pangan|camilan|makanan|kuliner|snack/i.test(name + ' ' + category)) {
    return illustrations + 'jajanan.webp';
  }
  return '/illustrations/banjarsari-market.png';
}

type Props = Pick<ImageProps, 'fill' | 'width' | 'height' | 'className' | 'sizes' | 'alt'> & {
  src?: string | null;
  name: string;
  category?: string;
  labelClassName?: string;
};

export default function ProductPreview({ src, name, category = '', labelClassName, alt, ...image }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const original = typeof src === 'string' ? src.trim() : '';
  const preview = !original || original === failed;
  return <>
    <Image {...image} src={preview ? exampleImage(name, category) : original}
      alt={preview && alt ? 'Ilustrasi katalog untuk ' + name : alt}
      title={preview ? 'Ilustrasi katalog' : undefined}
      unoptimized onError={() => { if (!preview) setFailed(original); }} />
    {preview && labelClassName && <span className={labelClassName}>Ilustrasi</span>}
  </>;
}
