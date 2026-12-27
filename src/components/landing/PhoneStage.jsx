import React, { useEffect, useRef, useState } from 'react';
import { cssMatrix, poseMatrix, prefersReducedMotion, REST, springStep } from './pose';
import { PERSPECTIVE, SCREEN } from './sizes';

const CANVAS_MARGIN = 90; // room for the phone to lean out of its box
const MAX_TURN = 0.75;

/**
 * A 3D phone with a live screen. `children` is the screen (390 x 844 points),
 * `pose` is where the phone should stand, `behind` is drawn behind it in the
 * same 3D space (it gets the class `stage-behind`).
 * The phone follows the pointer a little and can be turned by dragging.
 */
export default function PhoneStage({ children, pose, behind, fill = 0.92, label }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const screenRef = useRef(null);
  const shadowRef = useRef(null);
  const glareRef = useRef(null);
  const behindRef = useRef(null);
  const poseRef = useRef(pose);
  const wakeRef = useRef(() => {});
  const [hasModel, setHasModel] = useState(false);

  useEffect(() => {
    poseRef.current = { ...REST, ...pose };
    wakeRef.current();
  }, [pose]);

  useEffect(() => {
    const stage = stageRef.current;
    const still = prefersReducedMotion();
    const value = { ...REST, ...poseRef.current };
    const speed = { ...REST };
    const pointer = { x: 0, y: 0 };
    const turn = { x: 0, y: 0, from: null };
    let scale = 1;
    let model = null;
    let loading = false;
    let visible = false;
    let gone = false;
    let frame = 0;
    let last = 0;

    const draw = (now) => {
      const target = { ...poseRef.current };
      target.ry += pointer.x * 0.13 + turn.x;
      target.rx += pointer.y * 0.08 + turn.y;
      if (still) Object.assign(value, target);
      else {
        target.y += Math.sin(now / 1500) * 5;
        target.ry += Math.sin(now / 2300) * 0.02;
        // Two short steps stay stable even when a frame comes late.
        const dt = Math.min((now - last) / 1000, 0.05) / 2;
        springStep(value, speed, target, dt);
        springStep(value, speed, target, dt);
      }
      last = now;
      const px = { ...value };
      for (const k of ['x', 'y', 'z']) px[k] *= scale;
      const matrix = poseMatrix(px, scale);
      screenRef.current.style.transform = cssMatrix(matrix);
      shadowRef.current.style.transform = cssMatrix(
        poseMatrix({ ...px, x: px.x + 26 * scale, y: px.y - 46 * scale, z: px.z - 90 * scale }, scale),
      );
      glareRef.current.style.transform = `translateX(${(value.ry * 130).toFixed(1)}%)`;
      if (behindRef.current) {
        behindRef.current.style.transform = cssMatrix(
          poseMatrix({ ...REST, z: -130 * scale, ry: value.ry * 0.35, rx: value.rx * 0.35 }, scale),
        );
      }
      model?.render(matrix);
    };

    const loop = (now) => {
      draw(now);
      frame = visible && !still ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      if (visible && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    };
    wakeRef.current = wake;

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = stage;
      if (!w || !h) return;
      scale = Math.min(w / (SCREEN.width + 60), h / (SCREEN.height + 40)) * fill;
      model?.resize(w + 2 * CANVAS_MARGIN, h + 2 * CANVAS_MARGIN);
      draw(performance.now());
    };

    const loadModel = async () => {
      loading = true;
      try {
        const { createPhone } = await import('./phoneModel');
        if (gone) return;
        model = createPhone(canvasRef.current);
        resize();
        setHasModel(true);
      } catch {
        // No WebGL: the plain CSS frame around the screen stays.
      }
    };

    const sizeWatcher = new ResizeObserver(resize);
    sizeWatcher.observe(stage);
    const viewWatcher = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !loading) loadModel();
        wake();
      },
      { rootMargin: '120px' },
    );
    viewWatcher.observe(stage);

    const onPointer = (e) => {
      if (turn.from) {
        const clamp = (v) => Math.max(-MAX_TURN, Math.min(MAX_TURN, v));
        turn.x = clamp((e.clientX - turn.from.x) / 260);
        turn.y = clamp((e.clientY - turn.from.y) / 420);
      } else if (e.pointerType === 'mouse') {
        const box = stage.getBoundingClientRect();
        pointer.x = Math.max(-1, Math.min(1, (e.clientX - box.left - box.width / 2) / 700));
        pointer.y = Math.max(-1, Math.min(1, (e.clientY - box.top - box.height / 2) / 500));
      }
      if (still && turn.from) wake();
    };
    const onDown = (e) => {
      if (e.target.closest('button')) return;
      turn.from = { x: e.clientX, y: e.clientY };
    };
    const onUp = () => {
      turn.from = null;
      turn.x = 0;
      turn.y = 0;
      if (still) wake();
    };
    stage.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      sizeWatcher.disconnect();
      viewWatcher.disconnect();
      stage.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      model?.dispose();
    };
  }, [fill]);

  return (
    <div
      ref={stageRef}
      className={`stage ${hasModel ? 'has-model' : ''}`}
      style={{ perspective: `${PERSPECTIVE}px` }}
      role="group"
      aria-label={label}
    >
      {behind && <div ref={behindRef} className="stage-behind">{behind}</div>}
      <div ref={shadowRef} className="stage-shadow" />
      <canvas ref={canvasRef} className="stage-canvas" style={{ inset: -CANVAS_MARGIN }} aria-hidden="true" />
      <div ref={screenRef} className="stage-screen">
        <div className="stage-glass">
          {children}
          <div ref={glareRef} className="stage-glare" />
        </div>
      </div>
    </div>
  );
}
