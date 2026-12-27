import React, { useEffect, useRef, useState } from 'react';
import icon from '../../assets/landing/mark.webp';
import { prefersReducedMotion } from './pose';

/** The app icon in glass. `active` is the strand (0-4) that glows, or null. */
export default function GlassMark({ active }) {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const activeRef = useRef(active);
  const wakeRef = useRef(() => {});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    activeRef.current = active;
    wakeRef.current();
  }, [active]);

  useEffect(() => {
    const box = boxRef.current;
    const still = prefersReducedMotion();
    const lit = [0, 0, 0, 0, 0];
    const aim = { x: 0, y: 0 };
    const turn = { x: 0, y: 0 };
    let model = null;
    let loading = false;
    let visible = false;
    let gone = false;
    let frame = 0;

    const draw = (now) => {
      frame = 0;
      if (!model) return;
      const ease = still ? 1 : 0.07;
      for (let i = 0; i < 5; i += 1) lit[i] += ((activeRef.current === i ? 1 : 0) - lit[i]) * ease;
      turn.x += (aim.x - turn.x) * ease;
      turn.y += (aim.y - turn.y) * ease;
      model.render({
        rx: turn.y * 0.3 + (still ? 0 : Math.sin(now / 2600) * 0.07),
        ry: turn.x * 0.45 - 0.18 + (still ? 0 : Math.sin(now / 3400) * 0.22),
        lit,
        time: still ? 0 : now / 1000,
      });
      if (visible && !still) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (visible && !frame) frame = requestAnimationFrame(draw);
    };
    wakeRef.current = wake;

    const resize = () => {
      if (!box.clientWidth) return;
      model?.resize(box.clientWidth, box.clientHeight);
      wake();
    };
    const load = async () => {
      loading = true;
      try {
        const { createGlassMark } = await import('./glassMarkModel');
        if (gone) return;
        const created = await createGlassMark(canvasRef.current);
        if (gone) {
          created.dispose();
          return;
        }
        model = created;
        resize();
        setReady(true);
      } catch {
        // No WebGL: the icon's picture stays.
      }
    };
    const sizeWatcher = new ResizeObserver(resize);
    sizeWatcher.observe(box);
    const viewWatcher = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !loading) load();
        wake();
      },
      { rootMargin: '200px' },
    );
    viewWatcher.observe(box);
    const onPointer = (e) => {
      if (still || e.pointerType !== 'mouse') return;
      const r = box.getBoundingClientRect();
      aim.x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / r.width));
      aim.y = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / r.height));
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      sizeWatcher.disconnect();
      viewWatcher.disconnect();
      window.removeEventListener('pointermove', onPointer);
      model?.dispose();
    };
  }, []);

  return (
    <div ref={boxRef} className={`glass-mark ${ready ? 'has-model' : ''}`} aria-hidden="true">
      <img src={icon} alt="" width="900" height="900" loading="lazy" />
      <canvas ref={canvasRef} />
    </div>
  );
}
