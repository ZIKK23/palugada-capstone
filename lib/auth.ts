import { db, doc, getDoc, setDoc, serverTimestamp } from '@/lib/firestore/client';
/**
 * Ambil dokumen user lengkap dari Firestore.
 */
export async function getUserDocument(uid: string) {
  const snap = await getDoc(doc(db, 'users', uid));
  const data = snap.data();
  if (!data) return null;
  const text = (key: string) => typeof data[key]==='string' ? data[key] as string : undefined;
  return {
    email:text('email'),displayName:text('displayName'),photoURL:text('photoURL'),alamat:text('alamat'),
    kewarganegaraan:text('kewarganegaraan'),noTelepon:text('noTelepon'),
  };
}

/**
 * Update dokumen user di Firestore.
 */
export async function updateUserDocument(
  uid: string,
  data: {
    displayName?: string | null;
    photoURL?: string | null;
    alamat?: string;
    kewarganegaraan?: string;
    noTelepon?: string;
  }
) {
  const userRef = doc(db, 'users', uid);
  const cleanData: Record<string, unknown> = {
    ...data,
    updatedAt: serverTimestamp(),
  };
  
  // Hapus properti undefined agar Firestore tidak error
  Object.keys(cleanData).forEach(key => {
    if (cleanData[key] === undefined) {
      delete cleanData[key];
    }
  });

  await setDoc(userRef, cleanData, { merge: true });
}


