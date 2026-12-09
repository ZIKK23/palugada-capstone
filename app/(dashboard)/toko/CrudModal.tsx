'use client';

import { useEffect, useId, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import styles from './toko.module.css';

interface CrudModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onSubmit?: (event: FormEvent) => void;
  footer?: ReactNode;
  children: ReactNode;
}

const CrudModal = ({
  open,
  title,
  subtitle,
  busy = false,
  error,
  onClose,
  onSubmit,
  footer,
  children,
}: CrudModalProps) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  const content = (
    <>
      <div className={styles.sheetHandle} aria-hidden />
      <div className={styles.modalHead}>
        <div className={styles.modalTitleGroup}>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p className={styles.modalSubtitle}>{subtitle}</p>}
        </div>
        <button
          type="button"
          className={styles.iconBtn}
          disabled={busy}
          aria-label="Tutup"
          onClick={onClose}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      <div className={styles.modalBody}>
        {error && (
          <p role="alert" className={styles.notice}>
            {error}
          </p>
        )}
        {children}
      </div>
      {footer && <div className={`${styles.modalFoot} ${styles.crudModalFoot}`}>{footer}</div>}
    </>
  );

  return (
    <div
      className={`${styles.modalOverlay} ${styles.crudModalOverlay}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      {onSubmit ? (
        <form className={`${styles.modalCard} ${styles.crudModalCard}`} onSubmit={onSubmit}>
          {content}
        </form>
      ) : (
        <div className={`${styles.modalCard} ${styles.crudModalCard}`}>{content}</div>
      )}
    </div>
  );
};

export default CrudModal;
