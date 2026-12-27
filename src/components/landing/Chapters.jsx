import React, { useEffect, useRef, useState } from 'react';
import PhoneStage from './PhoneStage';
import { CalendarScreen, FeedbackScreen, RosterScreen } from './screens';

const CHAPTERS = [
  {
    title: 'Plan the day',
    text: 'Classes and events share one calendar with the rooms and simulators they need. If something is already booked, SimuFlow refuses the double booking.',
    pose: { ry: -0.36, rx: 0.06, rz: 0.03 },
    Screen: CalendarScreen,
  },
  {
    title: 'See who came',
    text: 'Participants tap the tag in the room and appear on the list. The teacher watches it fill and can add someone by hand.',
    pose: { ry: 0.34, rx: 0.05, rz: -0.03 },
    Screen: RosterScreen,
  },
  {
    title: 'Hear how it went',
    text: 'After the session, participants rate it in the app. Answers are anonymous: administrators see averages and comments for the whole session.',
    pose: { ry: -0.24, rx: -0.07, rz: 0.02 },
    Screen: FeedbackScreen,
  },
];

/** One phone stays in place while the text scrolls; its screen follows the text. */
export default function Chapters() {
  const [current, setCurrent] = useState(0);
  const [seen, setSeen] = useState(false);
  const refs = useRef([]);

  useEffect(() => {
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          setCurrent(refs.current.indexOf(entry.target));
          setSeen(true);
        }
      },
      // The chapter that crosses this line of the window is the current one.
      { rootMargin: '-64% 0px -35% 0px' },
    );
    refs.current.forEach((el) => watcher.observe(el));
    return () => watcher.disconnect();
  }, []);

  return (
    <section id="how" className="chapters">
      <div className="chapters-phone">
        <PhoneStage pose={CHAPTERS[current].pose} label="SimuFlow app: calendar, attendees and feedback">
          {CHAPTERS.map(({ title, Screen }, i) => (
            <div key={title} className={`app-layer ${i === current ? 'is-on' : ''}`} inert={i !== current}>
              <Screen active={seen && i === current} />
            </div>
          ))}
        </PhoneStage>
      </div>
      <div className="chapters-text">
        {CHAPTERS.map(({ title, text }, i) => (
          <article key={title} ref={(el) => { refs.current[i] = el; }} className={i === current ? 'is-on' : ''}>
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
