'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ACCOUNT_EVENT, accountSession, signOutAccount, type AccountUser } from '@/lib/account/client';
import { clearAnalyticsCache } from '@/lib/firestore/analytics';

interface AuthContextType {
  user: AccountUser | null;
  role: AccountUser['role'] | null;
  photoURL: string | null;
  displayName: string | null;
  loading: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user:null,role:null,photoURL:null,displayName:null,loading:true,logout:async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,setUser] = useState<AccountUser | null>(null);
  const [loading,setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let sequence = 0;
    async function update() {
      const current = ++sequence;
      try {
        const next = await accountSession();
        if (active && current===sequence) setUser(previous =>
          JSON.stringify(previous)===JSON.stringify(next) ? previous : next);
      } catch {
        // Keep the existing view if upstream is temporarily unavailable.
      } finally {
        if (active && current===sequence) setLoading(false);
      }
    }
    const updateVisible = () => { if (document.visibilityState==='visible') void update(); };
    void update();
    const timer = window.setInterval(updateVisible,300_000); // 5 menit; fokus tab dan aksi akun tetap langsung mengecek
    window.addEventListener(ACCOUNT_EVENT,update);
    document.addEventListener('visibilitychange',updateVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener(ACCOUNT_EVENT,update);
      document.removeEventListener('visibilitychange',updateVisible);
    };
  }, []);

  // Data analitik superadmin di tab ini tidak boleh terbawa ke akun lain:
  // dikosongkan begitu akun yang login berganti atau sesi berakhir.
  const lastUid = useRef<string | null>(null);
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (lastUid.current && lastUid.current !== uid) clearAnalyticsCache();
    lastUid.current = uid;
  }, [user]);

  const logout = async () => {
    clearAnalyticsCache();
    await signOutAccount();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{user,role:user?.role ?? null,photoURL:user?.photoURL ?? null,
      displayName:user?.displayName ?? null,loading,logout}}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
