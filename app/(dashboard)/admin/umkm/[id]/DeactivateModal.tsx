'use client';

import { useEffect, useState, type FormEvent } from 'react';
import styles from '../umkm.module.css';
import detail from './detail.module.css';

const MIN = 5;
const MAX = 500;

interface Props {
  itemName: string;
  /** Toko berpemilik: item dikunci dan seller melihat alasannya. */
  locks: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export default function DeactivateModal({ itemName, locks, busy, onCancel, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const length = reason.trim().length;
  const valid = length >= MIN && length <= MAX;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !busy) onConfirm(reason.trim());
  };

  return (
    <div className={styles.modalBackdrop} onClick={() => !busy && onCancel()}>
      <form
        className={`${styles.modal} ${detail.modalWide}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="deactivate-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h2 id="deactivate-title" className={styles.modalTitle}>Nonaktifkan &ldquo;{itemName}&rdquo;?</h2>
        <p className={styles.modalDesc}>
          {locks
            ? 'Item disembunyikan dari katalog dan dikunci. Seller melihat alasan ini dan tidak bisa mengaktifkannya lagi sampai Anda membuka kunci.'
            : 'Item disembunyikan dari katalog.'}
        </p>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Alasan</span>
          <textarea
            className={`${styles.fieldInput} ${detail.reasonInput}`}
            value={reason}
            maxLength={MAX}
            rows={4}
            autoFocus
            required
            onChange={(e) => setReason(e.target.value)}
            aria-describedby="deactivate-count"
          />
          <span id="deactivate-count" className={detail.counter} data-invalid={length > 0 && !valid}>
            {length}/{MAX} karakter{length < MIN ? ` (minimal ${MIN})` : ''}
          </span>
        </label>
        <div className={styles.modalActions}>
          <button type="button" className={styles.btnGhost} onClick={onCancel} disabled={busy}>Batal</button>
          <button type="submit" className={`${styles.btnDangerSolid} ${detail.dangerSolid}`} disabled={!valid || busy}>
            {busy ? 'Memproses…' : 'Nonaktifkan'}
          </button>
        </div>
      </form>
    </div>
  );
}
