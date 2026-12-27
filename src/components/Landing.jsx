import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import webPanel from '../assets/landing/web-panel.webp';
import webPanelSmall from '../assets/landing/web-panel-small.webp';
import Chapters from './landing/Chapters';
import HeroPhone from './landing/HeroPhone';
import Roles from './landing/Roles';
import { SiteFooter, SiteHeader } from './landing/SiteFrame';
import { APP_STORE_URL, AppleIcon, GooglePlayIcon, PLAY_STORE_URL } from './storeLinks';
import './landing/landing.css';

// The address shown in Contact. Empty: only the company and its postal address are shown.
const CONTACT_EMAIL = '';

function StoreLinks() {
  return (
    <div className="stores">
      <a href={APP_STORE_URL} target="_blank" rel="noreferrer"><AppleIcon />App Store</a>
      <a href={PLAY_STORE_URL} target="_blank" rel="noreferrer"><GooglePlayIcon />Google Play</a>
    </div>
  );
}

export default function Landing() {
  // Opened from another page as /#roles: the browser looked for the section before it was drawn.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
  }, []);

  return (
    <div className="site" id="top">
      <SiteHeader />
      <main>
        <section className="hero">
          <div className="hero-text">
            <h1>Run your simulation center from one app</h1>
            <p>
              Plan sessions, see who came and hear how it went. SimuFlow keeps rooms, simulators
              and people in one place.
            </p>
            <StoreLinks />
            <Link id="guest-start-btn" className="text-link" to="/guest/register">Visiting as a guest? Register here</Link>
          </div>
          <div className="hero-phone"><HeroPhone /></div>
        </section>

        <Chapters />

        <section id="web" className="web">
          <div className="web-text">
            <h2>The whole center on a big screen</h2>
            <p>
              Administrators open SimuFlow in the browser to see attendance, training hours and
              simulator use, manage the calendar and export reports.
            </p>
          </div>
          <figure className="browser">
            <div className="browser-bar" aria-hidden="true"><i /><i /><i /></div>
            <img
              src={webPanel}
              srcSet={`${webPanelSmall} 1120w, ${webPanel} 2240w`}
              sizes="(max-width: 1200px) 94vw, 1120px"
              width="2240"
              height="1438"
              loading="lazy"
              alt="SimuFlow web panel: people in the center now, student visits, classes held and simulator use, with sample data"
            />
          </figure>
        </section>

        <Roles />

        <section id="contact" className="contact">
          <h2>Contact</h2>
          <div>
            <h3>For simulation centers</h3>
            <p>SimuFlow is built and maintained by Abba group, MB.</p>
            <address>Plento g. 10B-34, LT-45396 Kaunas, Lithuania</address>
            {CONTACT_EMAIL && <a className="contact-mail" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>}
          </div>
          <div>
            <h3>Already use SimuFlow?</h3>
            <p>Open the chat in the app. The administrators of your center will answer there.</p>
            <StoreLinks />
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
