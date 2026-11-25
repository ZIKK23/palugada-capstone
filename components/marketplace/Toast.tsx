'use client';
import Link from 'next/link';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import styles from './storefront.module.css';

export interface ToastState { message: string; tone: 'ok' | 'error' }
interface ToastProps extends ToastState { action?: { href: string; label: string }; onClose: () => void }

/** Pemberitahuan singkat di bawah layar; hilang sendiri. */
const Toast = ({ message, tone, action, onClose }: ToastProps) => {
  useEffect(() => {
    const timer = window.setTimeout(onClose,tone === 'error' ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  },[message,tone,onClose]);
  return createPortal(<div className={styles.toast} role={tone === 'error' ? 'alert' : 'status'}>
    {tone === 'error' ? <CircleAlert size={20} aria-hidden/> : <CircleCheck size={20} aria-hidden/>}
    <span>{message}</span>
    {action && <Link href={action.href}>{action.label}</Link>}
  </div>,document.body);
};

export default Toast;
