import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { UserRole } from '@/lib/firestore/types';

/**
 * Ambil role user dari Firestore.
 * Mengembalikan 'pelanggan' | 'seller' | 'superadmin' | null jika tidak ditemukan.
 */
export async function getUserRole(uid: string): Promise<UserRole | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      return snap.data().role as UserRole;
    }
    return null;
  } catch (error) {
    console.error('[auth.ts] Gagal getUserRole dari Firestore:', error);
    return null;
  }
}

/**
 * Buat dokumen users/{uid} untuk akun baru, selalu dengan role 'pelanggan'.
 * Jika dokumen sudah ada, TIDAK menulis apa pun: role hanya boleh diubah server
 * (dulu login Google menimpa role admin menjadi pelanggan).
 */
export async function createUserDocument(
  uid: string,
  email: string,
  displayName?: string | null,
  photoURL?: string | null
) {
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) return;

  const data: Record<string, unknown> = {
    email,
    role: 'pelanggan',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (displayName) data.displayName = displayName;
  if (photoURL) data.photoURL = photoURL;

  await setDoc(userRef, data);
}

/**
 * Ambil dokumen user lengkap dari Firestore.
 */
export async function getUserDocument(uid: string) {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      return snap.data();
    }
    return null;
  } catch {
    return null;
  }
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
  const cleanData: Record<string, any> = {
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


