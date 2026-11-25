'use client';
import { Minus, Plus } from 'lucide-react';
import styles from './storefront.module.css';

interface StepperProps { value: number; max: number; label: string; disabled?: boolean; readOnly?: boolean; onChange: (value: number) => void }

const Stepper = ({ value, max, label, disabled, readOnly, onChange }: StepperProps) => <div className={styles.stepper}>
  <button type="button" disabled={disabled || !(value > 1)} aria-label={`Kurangi ${label}`} onClick={() => onChange(value - 1)}><Minus size={18} aria-hidden/></button>
  {readOnly ? <output aria-label={`Jumlah ${label}`}>{value}</output>
    : <input type="number" inputMode="numeric" min={1} max={max} value={value || ''} disabled={disabled} aria-label={`Jumlah ${label}`} onChange={event => onChange(Number(event.target.value))}/>}
  <button type="button" disabled={disabled || value >= max} aria-label={`Tambah ${label}`} onClick={() => onChange(value + 1)}><Plus size={18} aria-hidden/></button>
</div>;

export default Stepper;
