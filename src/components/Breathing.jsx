import { useEffect, useRef, useState } from "react";
import { useAppLocked } from "./AppGate";
import Qualm from "./Qualm";

const duration = 60;
export default function Breathing({ onDismiss }) {
  const modal = useRef(null);
  const locked = useAppLocked();
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const done = elapsed >= duration;
  const inhale = elapsed % 10 < 4;

  useEffect(() => {
    const dialog = modal.current;
    if(locked){setRunning(false);return;}
    dialog.showModal();
    const pause = () => { if (document.hidden) setRunning(false); };
    document.addEventListener("visibilitychange", pause);
    return () => {
      dialog.close();
      document.removeEventListener("visibilitychange", pause);
    };
  }, [locked]);

  useEffect(() => {
    if (!running) return;
    const start = performance.now() - elapsed*1000;
    const timer = setInterval(() => {
      const t = Math.min(duration, (performance.now()-start)/1000);
      setElapsed(t);
      if (t >= duration) setRunning(false);
    }, 100);
    return () => clearInterval(timer);
  }, [running]);

  function toggle() {
    if (done) setElapsed(0);
    setRunning(!running);
  }

  const phase = elapsed % 10;
  const progress = inhale ? phase/4 : (10-phase)/6;
  return (
    <dialog ref={modal} className="breathing" aria-labelledby="breath-title" onCancel={onDismiss}
      onClick={e => { if (e.target === e.currentTarget) onDismiss(); }}>
      <div>
        <button type="button" className="breath-close" aria-label="Закрыть" onClick={onDismiss}>×</button>
        <h2 id="breath-title">Дышим с Квалмом</h2>
        <p>Вдох на 4 секунды, выдох на 6. Дыши в удобном темпе.</p>
        <div className="breath-circle" style={{"--scale": .62 + .38 * progress}}>
          <Qualm face={done ? "amazing" : "good"} />
        </div>
        <strong aria-live="polite">{done ? "Минута прошла!" : running ? (inhale ? "Вдох" : "Выдох") : elapsed ? "Пауза" : "Начнём?"}</strong>
        <span>{Math.ceil(duration - elapsed)} сек.</span>
        <progress value={elapsed} max={duration} aria-label="Прогресс занятия" />
        <button type="button" className="home-primary" onClick={toggle}>
          {done ? "Ещё раз" : running ? "Пауза" : elapsed ? "Продолжить" : "Начать"}
        </button>
      </div>
    </dialog>
  );
}
