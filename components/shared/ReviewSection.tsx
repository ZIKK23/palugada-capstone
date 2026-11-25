'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { CircleCheck, MessageSquareText, Pencil, Star } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import type { ReviewItem } from '@/lib/firestore/types';
import {
  getReviews,
  addReview,
  updateReview,
  getUserReview,
  calculateAverageRating,
} from '@/lib/firestore/reviews';
import store from '@/components/marketplace/storefront.module.css';
import styles from './reviews.module.css';

interface ReviewSectionProps {
  itemId: string;
  itemType: 'product' | 'service';
  itemName?: string;
}

const stars = [1, 2, 3, 4, 5];

const StarRating = ({ rating, size = 18 }: { rating: number; size?: number }) => (
  <span className={styles.stars} role="img" aria-label={`${rating} dari 5 bintang`}>
    {stars.map((star) => <Star key={star} size={size} aria-hidden data-on={star <= rating} />)}
  </span>
);

const StarPicker = ({ rating, onChange }: { rating: number; onChange: (rating: number) => void }) => (
  <fieldset className={styles.picker}>
    <legend>Nilai</legend>
    {stars.map((star) => (
      <label key={star}>
        <input type="radio" name="rating" value={star} checked={rating === star} onChange={() => onChange(star)} aria-label={`${star} bintang`} />
        <Star size={28} aria-hidden data-on={star <= rating} />
      </label>
    ))}
    <span>{rating} dari 5</span>
  </fieldset>
);

export default function ReviewSection({ itemId, itemType, itemName }: ReviewSectionProps) {
  const { user } = useAuth();

  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);

  // The current user's existing review (if any)
  const [myReview, setMyReview] = useState<ReviewItem | null>(null);

  // Edit mode: true = actively editing (form is open), false = showing existing review read-only
  const [isEditing, setIsEditing] = useState(false);

  // Form states
  const [ratingInput, setRatingInput] = useState<number>(5);
  const [commentInput, setCommentInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fetchReviewsData = useCallback(async () => {
    if (!itemId) return;
    setLoading(true);
    const data = await getReviews(itemId, itemType);
    setReviews(data);
    setLoading(false);
  }, [itemId, itemType]);

  useEffect(() => {
    fetchReviewsData();
  }, [fetchReviewsData]);

  // Fetch current user's review whenever user or reviews change
  useEffect(() => {
    if (!user || !itemId) {
      setMyReview(null);
      setIsEditing(false);
      return;
    }
    getUserReview(itemId, itemType, user.uid).then((existing) => {
      setMyReview(existing);
      if (existing) {
        // Pre-fill form with existing values (ready if they open edit)
        setRatingInput(existing.rating);
        setCommentInput(existing.comment);
        setIsEditing(false); // start in read mode
      } else {
        setRatingInput(5);
        setCommentInput('');
      }
    });
  }, [user, itemId, itemType, reviews]);

  const { average, count } = calculateAverageRating(reviews);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!user) {
      setErrorMsg('Anda harus masuk terlebih dahulu untuk mengirim ulasan.');
      return;
    }
    if (!commentInput.trim()) {
      setErrorMsg('Silakan tulis komentar atau masukan Anda.');
      return;
    }

    try {
      setSubmitting(true);
      const userName = user.displayName || user.email?.split('@')[0] || 'Pengguna';
      const userPhoto = user.photoURL || null;

      if (myReview) {
        // UPDATE existing review
        await updateReview(myReview.review_id, {
          rating: ratingInput,
          comment: commentInput.trim(),
        });
        setSuccessMsg('Ulasan Anda berhasil diperbarui!');
      } else {
        // ADD new review
        await addReview({
          item_id: itemId,
          item_type: itemType,
          user_id: user.uid,
          user_name: userName,
          user_photo: userPhoto,
          rating: ratingInput,
          comment: commentInput.trim(),
        });
        setSuccessMsg('Terima kasih! Ulasan dan rating Anda berhasil dikirim.');
      }

      setIsEditing(false);
      await fetchReviewsData();
    } catch (err: unknown) {
      console.error('[ReviewSection] Submit error:', err);
      const detailMsg = err instanceof Error && err.message ? `: ${err.message}` : '.';
      setErrorMsg(`Gagal mengirim ulasan${detailMsg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelEdit = () => {
    // Reset form back to the saved values
    if (myReview) {
      setRatingInput(myReview.rating);
      setCommentInput(myReview.comment);
    }
    setErrorMsg('');
    setSuccessMsg('');
    setIsEditing(false);
  };

  const noun = itemType === 'product' ? 'produk' : 'jasa';
  const startEdit = () => {
    setIsEditing(true);
    setErrorMsg('');
    setSuccessMsg('');
  };

  return (
    <section className={`${store.block} ${styles.reviews}`}>
      <h2>Ulasan pembeli</h2>
      {itemName && <p>{itemName}</p>}

      {count > 0 && (
        <div className={styles.overview}>
          <div className={styles.score}>
            <strong>{average.toFixed(1)}</strong>
            <StarRating rating={Math.round(average)} size={18} />
            <span>{count} ulasan</span>
          </div>
          <div className={styles.bars} aria-hidden>
            {[...stars].reverse().map((star) => {
              const total = reviews.filter((review) => Math.round(review.rating) === star).length;
              return <div key={star}><span>{star}</span><Star size={14} /><i><b style={{ width: `${total / count * 100}%` }} /></i><span>{total}</span></div>;
            })}
          </div>
        </div>
      )}

      {loading ? <p className={styles.status} role="status">Memuat ulasan…</p>
        : reviews.length === 0 ? (
          <div className={styles.status}>
            <MessageSquareText size={32} aria-hidden />
            <p>Belum ada ulasan. Jadilah yang pertama menilai {noun} ini.</p>
          </div>
        ) : (
          <ul className={styles.list}>
            {reviews.map((rev) => {
              const isOwnReview = user?.uid === rev.user_id;
              return (
                <li key={rev.review_id}>
                  <span className={styles.avatar} aria-hidden>
                    {rev.user_photo
                      ? <Image src={rev.user_photo} alt="" width={40} height={40} />
                      : (rev.user_name || 'U').charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <strong>{rev.user_name}{isOwnReview && ' (Anda)'}</strong>
                    <StarRating rating={rev.rating} size={14} />
                    <p>{rev.comment}</p>
                    {rev.createdAt && <time>{new Date(rev.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</time>}
                    {isOwnReview && !isEditing && (
                      <button type="button" className={store.outline} onClick={startEdit}><Pencil size={16} aria-hidden />Ubah ulasan</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

      {successMsg && <p role="status" className={styles.success}><CircleCheck size={18} aria-hidden />{successMsg}</p>}

      {!user ? (
        <div className={styles.prompt}>
          <p>Masuk untuk memberi nilai dan ulasan.</p>
          <Link href="/login" className={store.outline}>Masuk</Link>
        </div>
      ) : (!myReview || isEditing) && (
        <form onSubmit={handleSubmit} className={styles.form}>
          <h3>{myReview ? 'Ubah ulasan Anda' : 'Tulis ulasan'}</h3>
          <StarPicker rating={ratingInput} onChange={setRatingInput} />
          <label htmlFor="review-comment">Ulasan</label>
          <textarea
            id="review-comment"
            rows={3}
            placeholder={`Ceritakan pengalaman Anda dengan ${noun} ini`}
            value={commentInput}
            onChange={(e) => setCommentInput(e.target.value)}
            aria-describedby={errorMsg ? 'review-error' : undefined}
          />
          {errorMsg && <p role="alert" id="review-error" className={styles.error}>{errorMsg}</p>}
          <div className={store.detailActions}>
            <button type="submit" disabled={submitting} className={store.primary}>
              {submitting ? 'Menyimpan…' : myReview ? 'Simpan ulasan' : 'Kirim ulasan'}
            </button>
            {myReview && <button type="button" onClick={handleCancelEdit} disabled={submitting} className={store.outline}>Batal</button>}
          </div>
        </form>
      )}
    </section>
  );
}
