import React from 'react';
import '@/lib/firestore/catalog-version';
import BuyerNav from "@/components/marketplace/BuyerNav";
import Footer from "@/components/shared/Footer";
import { FavoritesProvider } from "@/context/FavoritesContext";
import "../styles/public-responsive.css";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <FavoritesProvider>
      <div className="davy-theme" style={{ minHeight: '100vh' }}>
        <div className="app-root">
          <BuyerNav />
          {children}
          <Footer />
        </div>
      </div>
    </FavoritesProvider>
  );
}
