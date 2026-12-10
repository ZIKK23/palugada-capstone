import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';

const BATCH = 499; // Satu operasi tambahan untuk penghitung harian.
const MAX_DAILY = BATCH * 2;

export async function pruneAnalyticsEvents(now = Timestamp.now()) {
  const db = adminDb();
  const day = now.toDate().toISOString().slice(0, 10);
  const state = db.doc('maintenance/analyticsRetention');
  let deleted = 0;
  for (let page = 0; page < 2; page++) {
    const count = await db.runTransaction(async tx => {
      const previous = await tx.get(state);
      const used = previous.get('day') === day ? Number(previous.get('deleted')) || 0 : 0;
      if (used >= MAX_DAILY) return 0;
      const due = await tx.get(db.collection('analytics_events').where('expireAt','<=',now)
        .orderBy('expireAt').limit(Math.min(BATCH, MAX_DAILY - used)).select('expireAt'));
      if (due.empty) return 0;
      for (const doc of due.docs) tx.delete(doc.ref);
      tx.set(state, { day, deleted: used + due.size });
      return due.size;
    });
    deleted += count;
    if (count < BATCH) break;
  }
  return { deleted };
}