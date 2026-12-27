import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import PhoneStage from './PhoneStage';
import { prefersReducedMotion } from './pose';
import { HomeScreen } from './screens';

const IDLE = { x: -76, y: -26, z: 40, rx: 0.1, ry: -0.42, rz: 0.05 };
const TOUCH = { x: -30, y: 14, z: -70, rx: -0.2, ry: -0.2, rz: 0.02 };
const SHOW = { x: -66, y: -10, z: 60, rx: 0.02, ry: -0.24, rz: 0.03 };

/** The phone taps the tag on the room sign, and its owner is checked in. */
export default function HeroPhone() {
  const [phase, setPhase] = useState('home');
  const [touching, setTouching] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);
  const started = useRef(false);
  const timers = useRef([]);

  const checkIn = useCallback(() => {
    started.current = true;
    if (prefersReducedMotion()) {
      setCheckedIn(true);
      setPhase('done');
      return;
    }
    const after = (ms, fn) => timers.current.push(setTimeout(fn, ms));
    setPhase('reading');
    after(520, () => setTouching(true));
    after(1050, () => {
      setCheckedIn(true);
      setPhase('done');
    });
    after(1700, () => setTouching(false));
  }, []);

  useEffect(() => {
    const first = setTimeout(() => {
      if (!started.current && !prefersReducedMotion()) checkIn();
    }, 2200);
    const list = timers.current;
    return () => {
      clearTimeout(first);
      list.forEach(clearTimeout);
    };
  }, [checkIn]);

  const pose = phase === 'home' ? IDLE : phase === 'reading' || touching ? TOUCH : SHOW;
  const sign = (
    <div className={`room-sign ${touching ? 'is-touched' : ''}`}>
      <i /><i /><i />
      <div className="room-sign-plate">
        <strong>A2-05</strong>
        <span>Skills room</span>
        <Icon name="tap" size={76} />
      </div>
    </div>
  );

  return (
    <PhoneStage pose={pose} behind={sign} fill={0.94} label="SimuFlow app: checking in to a session">
      <HomeScreen phase={phase} checkedIn={checkedIn} onCheckIn={checkIn} onClose={() => setPhase('home')} />
    </PhoneStage>
  );
}
