// The app's screens (version 1.5.7, light look), rebuilt in HTML at the app's own
// size of 390 x 844 points. The names and rooms are made up.
import React, { useEffect, useMemo, useState } from 'react';
import Icon from './Icon';
import { prefersReducedMotion } from './pose';

function StatusBar() {
  return (
    <div className="app-status" aria-hidden="true">
      <span>9:41</span>
      <i className="app-island" />
      <svg viewBox="0 0 66 14" width="66" height="14" fill="currentColor">
        <rect x="0" y="8" width="3.4" height="5" rx="1" />
        <rect x="5" y="5.8" width="3.4" height="7.2" rx="1" />
        <rect x="10" y="3.4" width="3.4" height="9.6" rx="1" />
        <rect x="15" y="1" width="3.4" height="12" rx="1" />
        <rect x="38.6" y="1.6" width="22" height="11" rx="3.4" fill="none" stroke="currentColor" opacity=".45" />
        <rect x="40.4" y="3.4" width="18.4" height="7.4" rx="1.8" />
        <path d="M26.8 13l2.3-2.8a3.6 3.6 0 0 0-4.6 0zM21 5.9l1.5 1.8a6.8 6.8 0 0 1 8.6 0l1.5-1.8a9.2 9.2 0 0 0-11.6 0z" />
      </svg>
    </div>
  );
}

function BottomBar() {
  return (
    <div className="app-tabs" aria-hidden="true">
      <span className="is-on"><Icon name="dashboard" />Dashboard</span>
      <span><Icon name="calendar" />Activity</span>
      <span><Icon name="settings" />Settings</span>
    </div>
  );
}

const Line = ({ icon, children }) => (
  <div className="app-line"><Icon name={icon} size={16} />{children}</div>
);

/** The student's home and the check-in sheet. phase: 'home' | 'reading' | 'done' */
export function HomeScreen({ phase, checkedIn, onCheckIn, onClose }) {
  return (
    <div className="app">
      <StatusBar />
      <h3 className="app-title">Dashboard</h3>
      <button type="button" className="app-checkin" onClick={onCheckIn} disabled={phase !== 'home'}>
        <span className="app-checkin-ring">
          {phase === 'reading' ? <i className="app-spinner" /> : <Icon name="tap" size={48} />}
        </span>
        <b>Check in</b>
        <small>Hold your phone to the tag in the room</small>
      </button>
      <h4 className="app-section">Next session</h4>
      <div className="app-card">
        <span className="app-muted">Tomorrow</span>
        <strong className="app-time">10:00–11:30</strong>
        <b>Resuscitation basics</b>
        <Line icon="room">A2-06</Line>
        <Line icon="person">Jonas Jonaitis</Line>
        <Icon name="next" className="app-card-next" />
      </div>
      <h4 className="app-section">Today</h4>
      <div className="app-card">
        {checkedIn ? (
          <>
            <b>Laparoscopy basics</b>
            <span className="app-muted">Checked in at 9:41</span>
          </>
        ) : (
          <b>You have not checked in today.</b>
        )}
      </div>
      <BottomBar />
      <div className={`app-scrim ${phase === 'done' ? 'is-open' : ''}`} />
      <div className={`app-sheet ${phase === 'done' ? 'is-open' : ''}`} inert={phase !== 'done'}>
        <i className="app-grip" />
        <span className="app-done"><Icon name="check" size={56} /></span>
        <h4>You are checked in</h4>
        <div className="app-card">
          <b className="app-card-title">Laparoscopy basics</b>
          <Line icon="clock">09:45–11:15</Line>
          <Line icon="room">A2-05</Line>
          <Line icon="person">Led by Rūta Vaitkienė</Line>
          <span className="app-label">Simulators</span>
          <span className="app-chips"><i>Laparoscope</i><i>7</i></span>
        </div>
        <button type="button" className="app-outline" onClick={onClose}>OK</button>
      </div>
    </div>
  );
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PLANS = [
  { time: '09:00 – 10:30', who: 'Jonas Jonaitis', what: 'Year 3 · gr. 12', room: 'A2-06' },
  { time: '11:00 – 12:30', who: 'Rūta Vaitkienė', what: 'Year 5 · gr. 4', room: 'A2-05' },
  { time: '10:00 – 11:30', who: 'Eglė Kazlauskaitė', what: 'Year 2 · gr. 7', room: 'A2-19' },
];
const NEW_PLAN = { time: '08:00 – 08:45', who: 'Rūta Vaitkienė', what: 'Year 6 · gr. 1', room: 'A2-19', fresh: true };

/** The center's calendar: days can be chosen, an event can be added. */
export function CalendarScreen({ active }) {
  const { first, days, today, title } = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      first: (start.getDay() + 6) % 7,
      days: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
      today: now.getDate(),
      title: start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    };
  }, []);
  const [day, setDay] = useState(today);
  const [added, setAdded] = useState(null);

  useEffect(() => {
    if (!active || added !== null) return undefined;
    const t = setTimeout(() => setAdded(today), prefersReducedMotion() ? 0 : 1100);
    return () => clearTimeout(t);
  }, [active, added, today]);

  // Every day gets a steady, made-up plan; Sundays stay empty except today.
  const plansOn = (d) => {
    const weekday = (first + d - 1) % 7;
    if (d === today) return [PLANS[0], PLANS[1]];
    if (weekday === 6) return [];
    return d % 3 === 0 ? [PLANS[2]] : [PLANS[d % 2], PLANS[2]];
  };
  const list = [...(added === day ? [NEW_PLAN] : []), ...plansOn(day)];
  const rows = Math.ceil((first + days) / 7);

  return (
    <div className="app">
      <StatusBar />
      <h3 className="app-heading">Centre schedule</h3>
      <div className="app-filters" aria-hidden="true">
        {['Simulators', 'Rooms', 'Teachers'].map((f) => <span key={f}>{f}<Icon name="down" size={16} /></span>)}
      </div>
      <div className="app-month">{title}<Icon name="dropdown" /></div>
      <div className="app-grid" style={{ '--row': rows > 5 ? '37px' : '44px' }}>
        {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
          <button
            key={d}
            type="button"
            className={d === day ? 'is-on' : ''}
            style={d === 1 ? { gridColumnStart: first + 1 } : undefined}
            onClick={() => setDay(d)}
            aria-label={`Show day ${d}`}
          >
            <b>{d}</b>
            <i>{plansOn(d).map((p) => <u key={p.time} />)}</i>
          </button>
        ))}
      </div>
      <div className="app-day">
        <button type="button" className="app-add" onClick={() => setAdded(day)} disabled={added === day}>
          <Icon name="add" size={20} />Add event
        </button>
        <span className="app-muted app-close"><Icon name="block" size={18} />Close this day</span>
      </div>
      <div className="app-agenda" key={day}>
        {list.length === 0 && <div className="app-card"><b>No events on this day</b></div>}
        {list.map((p) => (
          <div key={p.time} className={`app-event ${p.fresh ? 'is-fresh' : ''}`}>
            <strong>{p.time}</strong>
            <b>{p.who}</b>
            <span className="app-muted">{p.what}</span>
            <Line icon="room">{p.room}</Line>
          </div>
        ))}
      </div>
    </div>
  );
}

const PEOPLE = [
  { name: 'Jonas Jonaitis', role: 'Student', detail: 'Year 3, gr. 2', at: '10:05' },
  { name: 'Eglė Kazlauskaitė', role: 'Resident', detail: 'Cardiology', at: '10:06' },
  { name: 'Lukas Petraitis', role: 'Student', detail: 'Year 3, gr. 2', at: '10:06' },
];

/** The list of who came; it fills up while the chapter is on screen. */
export function RosterScreen({ active }) {
  const [came, setCame] = useState(0);
  const [byHand, setByHand] = useState(false);

  useEffect(() => {
    if (!active || came >= PEOPLE.length) return undefined;
    const t = setTimeout(() => setCame((n) => n + 1), prefersReducedMotion() ? 0 : came ? 1000 : 700);
    return () => clearTimeout(t);
  }, [active, came]);

  const total = came + (byHand ? 1 : 0);
  return (
    <div className="app">
      <StatusBar />
      <h3 className="app-bar"><Icon name="back" />Attendees ({total})</h3>
      <div className="app-card">
        <b className="app-card-title">Airway management</b>
        <Line icon="clock">10:00–11:30</Line>
        <Line icon="room">A2-05</Line>
        <Line icon="person">Led by Rūta Vaitkienė</Line>
      </div>
      <h4 className="app-section">Checked in ({total})</h4>
      <div className="app-people">
        {byHand && (
          <div className="app-card is-fresh">
            <b>Ona Onaitė</b>
            <span className="app-chips"><i>Guest</i><i>Added by hand</i></span>
          </div>
        )}
        {PEOPLE.slice(0, came).reverse().map((p) => (
          <div key={p.name} className="app-card is-fresh">
            <b>{p.name}</b>
            <span className="app-chips"><i>{p.role}</i></span>
            <Line icon="checkCircle">Checked in at {p.at}</Line>
          </div>
        ))}
      </div>
      <button type="button" className="app-fab" onClick={() => setByHand(true)} disabled={byHand}>
        <Icon name="personAdd" />Add attendee
      </button>
    </div>
  );
}

const QUESTIONS = ['How would you rate this session overall?', 'Was there enough time for hands-on practice?'];

/** The anonymous rating; the first stars fill by themselves, the rest is up to the visitor. */
export function FeedbackScreen({ active }) {
  const [stars, setStars] = useState([0, 0]);
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!active || touched || stars[0] === 5) return undefined;
    const t = setTimeout(() => setStars(([a, b]) => [a + 1, b]), prefersReducedMotion() ? 0 : stars[0] ? 130 : 900);
    return () => clearTimeout(t);
  }, [active, touched, stars]);

  const rate = (q, n) => {
    setTouched(true);
    setStars((s) => s.map((v, i) => (i === q ? n : v)));
  };

  return (
    <div className="app">
      <StatusBar />
      <h3 className="app-bar"><Icon name="back" />Rate the session</h3>
      {sent ? (
        <div className="app-thanks">
          <span className="app-done"><Icon name="check" size={56} /></span>
          <h4>Thank you!</h4>
          <span className="app-muted">Your rating has been sent.</span>
          <button type="button" className="app-outline" onClick={() => setSent(false)}>OK</button>
        </div>
      ) : (
        <>
          <div className="app-card">
            <b className="app-card-title">Laparoscopy basics</b>
            <Line icon="clock">09:45–11:15</Line>
          </div>
          <p className="app-note">
            <Icon name="lock" size={18} />
            Your name is not stored with your answers. Admins only see the averages and comments for the whole session.
          </p>
          {QUESTIONS.map((q, i) => (
            <div key={q} className="app-card">
              <b>{q}</b>
              <div className="app-stars">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => rate(i, n)} aria-label={`${q} ${n} of 5`} className={n <= stars[i] ? 'is-on' : ''}>
                    <Icon name={n <= stars[i] ? 'star' : 'starEmpty'} size={38} />
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="app-card app-comment">Comment (optional)</div>
          <button type="button" className="app-primary" disabled={!stars.some(Boolean)} onClick={() => setSent(true)}>Send rating</button>
        </>
      )}
    </div>
  );
}
