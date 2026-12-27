import React from 'react';
import { SiteFooter, SiteHeader } from './landing/SiteFrame';

export default function LegalLayout({ title, children }) {
  return (
    <div className="site">
      <SiteHeader />
      <main className="legal">
        <h1>{title}</h1>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
