import type { LucideIcon } from 'lucide-react';

/**
 * Ikon lucide sebaris teks/tombol. Dekoratif (aria-hidden); teks di sebelahnya yang dibaca pembaca layar.
 * verticalAlign menjaga ikon sejajar teks di tombol yang bukan flex.
 */
export default function Icon({ icon: Glyph, size = 16, fill }: { icon: LucideIcon; size?: number; fill?: boolean }) {
  return (
    <Glyph
      size={size}
      aria-hidden
      focusable={false}
      fill={fill ? 'currentColor' : 'none'}
      style={{ verticalAlign: '-0.2em', flexShrink: 0 }}
    />
  );
}
