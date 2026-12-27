import React, { useEffect, useRef, useState } from 'react';
import GlassMark from './GlassMark';
import { prefersReducedMotion } from './pose';

// In the order of the icon's five strands, from top to bottom.
const ROLES = [
  ['Administrators', 'Run the calendar, the rooms and the simulators, and answer questions in the chat.'],
  ['Teachers', 'Plan their classes and see who is in the room.'],
  ['Students', 'See the next session of their group and check in with a tap.'],
  ['Residents', 'Check in the same way and keep a history of their training.'],
  ['Guests', 'Register in the browser or the app for a visit or an event.'],
];

export default function Roles() {
  const [active, setActive] = useState(null);
  const [chosen, setChosen] = useState(false);
  const boxRef = useRef(null);

  // The strands light up one after another until the visitor picks one.
  useEffect(() => {
    if (chosen || prefersReducedMotion()) return undefined;
    let timer = 0;
    const watcher = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) {
        setActive((a) => a ?? 0);
        timer = setInterval(() => setActive((a) => ((a ?? -1) + 1) % ROLES.length), 3200);
      }
    });
    watcher.observe(boxRef.current);
    return () => {
      clearInterval(timer);
      watcher.disconnect();
    };
  }, [chosen]);

  const pick = (i) => {
    setChosen(true);
    setActive(i);
  };

  return (
    <section id="roles" className="roles" ref={boxRef}>
      <GlassMark active={active} />
      <div>
        <h2>Five roles, one flow</h2>
        <ul>
          {ROLES.map(([name, text], i) => (
            <li key={name} className={active === i ? 'is-on' : ''} onPointerEnter={() => pick(i)}>
              <button type="button" onClick={() => pick(i)} onFocus={() => pick(i)} aria-pressed={active === i}>{name}</button>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
