import React from 'react';
import { Link } from 'react-router-dom';
import appIcon from '../../assets/app-icon.png';
import './site.css';

const SECTIONS = [
  ['/#how', 'How it works'],
  ['/#web', 'Web panel'],
  ['/#roles', 'Roles'],
  ['/#contact', 'Contact'],
];

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header-bar">
        <a className="site-brand" href="/#top">
          <img src={appIcon} alt="" width="36" height="36" />
          SimuFlow
        </a>
        <nav aria-label="Sections">
          {SECTIONS.map(([href, name]) => <a key={href} href={href}>{name}</a>)}
        </nav>
        <Link id="admin-login-btn" className="site-signin" to="/admin">Admin sign in</Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <span>&copy; {new Date().getFullYear()} SimuFlow</span>
      <nav aria-label="Legal and access">
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/guest/register">Guest registration</Link>
      </nav>
    </footer>
  );
}
