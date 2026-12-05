"use client";

import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, FlaskConical, Inbox, Pause, Play, Route } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { destinations } from "./destinations";
import styles from "./home.module.css";

const icons = [Inbox, FlaskConical, BookOpen, Route];
const introKey = "tradepilot.intro.seen";
const scenes = [
  { mode: "海运", name: "Ocean Freight Desk", photo: "ocean.jpg", from: "盐田", pol: "CNYTN", pod: "USLAX" },
  { mode: "空运", name: "Air Freight Desk", photo: "air.jpg", from: "深圳", pol: "SZX", pod: "LAX" },
];

function Opening({ finish }: { finish: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const leaving = progress === 100;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    video.current?.play().catch(() => {});
    const start = performance.now();
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      const next = Math.min(100, Math.floor((now - start) / 20));
      setProgress(value => Math.max(value, next));
      if (next < 100) frame = requestAnimationFrame(tick);
    }
    return () => { cancelAnimationFrame(frame); element.close(); };
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(finish, 730);
    return () => clearTimeout(timer);
  }, [finish, leaving]);
  return <dialog ref={dialog} className={styles.opening} aria-label="同一片海平面" data-leaving={leaving || undefined}
    onCancel={e => { e.preventDefault(); setProgress(100); }}>
    <video ref={video} muted playsInline loop preload="none" aria-hidden="true" className={playing ? styles.playing : undefined}
      onPlaying={() => setPlaying(true)} onError={() => setPlaying(false)}>
      <source media="(max-aspect-ratio: 1/1)" src="/assets/painted-bow-swell.mp4" type="video/mp4" />
      <source src="/assets/painted-hull-swell.mp4" type="video/mp4" />
    </video>
    <div className={styles.atmosphere} />
    <img className={styles.plane} src="/assets/arrival.png" alt="" />
    <button autoFocus onClick={() => setProgress(100)}>跳过开屏 <ArrowRight size={16} /></button>
    <div className={styles.openTitle}><p>同一片海平面</p><strong>贸航</strong><span lang="en">TradePilot</span></div>
    <div className={styles.openFoot}>美线海空运工作台<span aria-hidden="true">{String(progress).padStart(3, "0")}%</span>
      <i aria-hidden="true" style={{ transform: `scaleX(${progress / 100})` }} /></div>
  </dialog>;
}

export function Hero() {
  const hero = useRef<HTMLElement>(null);
  const [opening, setOpening] = useState(false);
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(true);
  const scene = scenes[frame];
  useEffect(() => {
    const element = hero.current!;
    if (paused || reduced || !visible) { element.style.removeProperty("--scene-offset"); return; }
    let frame = 0;
    const paint = () => { frame = 0; element.style.setProperty("--scene-offset", Math.min(window.scrollY * .13, 70) + "px"); };
    const scroll = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { window.removeEventListener("scroll", scroll); cancelAnimationFrame(frame); };
  }, [paused, reduced, visible]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const preference = () => { setReduced(media.matches); if (media.matches) setOpening(false); };
    preference();
    if (!media.matches) {
      try { setOpening(!sessionStorage.getItem(introKey)); } catch { setOpening(true); }
    }
    let intersects = true;
    const update = () => setVisible(intersects && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { intersects = entry.isIntersecting; update(); });
    observer.observe(hero.current!);
    document.addEventListener("visibilitychange", update);
    media.addEventListener("change", preference);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      media.removeEventListener("change", preference);
    };
  }, []);
  useEffect(() => {
    if (opening || paused || reduced || !visible) return;
    const timer = window.setTimeout(() => setFrame(1 - frame), 8500);
    return () => clearTimeout(timer);
  }, [frame, opening, paused, reduced, visible]);

  // Keep the modal timeout independent of scroll and scene updates.
  const finish = useCallback(() => {
    try { sessionStorage.setItem(introKey, "1"); } catch { /* Storage is optional. */ }
    setOpening(false);
  }, []);

  return <>
    {opening && <Opening finish={finish} />}
    <section ref={hero} className={styles.hero} aria-labelledby="scene-title" data-paused={paused || opening || !visible || undefined}>
      {scenes.map((s, i) => <img key={s.photo} className={styles.sceneImage} data-active={i === frame} alt=""
        src={`/assets/${s.photo}`} fetchPriority={i === 0 ? "high" : "low"} />)}
      <div className={styles.scrim} />
      <div className={styles.heroCopy}>
        <p>TRADEPILOT　/　美线业务</p>
        <h1 id="scene-title" key={scene.mode + opening}><span className={styles.mask}><b>{scene.mode}工作台</b></span>
          <span className={styles.mask} lang="en"><b>{scene.name}</b></span></h1>
        <div>{scene.from} · {scene.pol}<i aria-hidden="true" />洛杉矶 · {scene.pod}</div>
      </div>
      <svg className={styles.flight} viewBox="0 0 560 185" aria-hidden="true">
        <path d="M30 152 Q225 -31 528 48" />
        <path className={styles.tracer} d="M30 152 Q225 -31 528 48" pathLength="100" />
        <circle cx="30" cy="152" r="4"/><circle cx="528" cy="48" r="4" />
        <text x="29" y="176">{scene.pol}</text><text x="526" y="32" textAnchor="end">{scene.pod}</text>
      </svg>
      <div className={styles.controls} role="group" aria-label="运输场景">
        {scenes.map((s, i) => <button key={s.mode} aria-pressed={i === frame} onClick={() => setFrame(i)}>{s.mode}</button>)}
        {!reduced && <button aria-label={paused ? "播放背景动画" : "暂停背景动画"} title={paused ? "播放背景动画" : "暂停背景动画"}
          onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>}
      </div>
      <nav aria-label="快捷业务入口" className={styles.quickbar}>
        {destinations.map(({ href, title, english }, i) => {
          const Icon = icons[i];
          return <Link key={href} href={href}><Icon aria-hidden="true" /><span><b>{title}</b><small lang="en">{english}</small></span><ArrowUpRight size={16} /></Link>;
        })}
      </nav>
    </section>
    <a href="#route-network" className={styles.scrollCue}>航线资源 <ArrowDown size={16} /></a>
  </>;
}
