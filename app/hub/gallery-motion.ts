// Ring projection adapted from Xiaxia Motion 23-card-ring (public/assets/GALLERY-REFERENCE-LICENSE.txt).
import type { CSSProperties } from "react";

export function ringPose(index: number, position: number, count: number, width: number): CSSProperties {
  const small = width < 600;
  const height = small ? 318 : 400;
  const cardWidth = Math.min(width * .76, 245);
  const cardHeight = small ? 205 : 225;
  const angle = (index - position) * 2 * Math.PI / count;
  const a = angle + (count > 6 ? .88 * Math.sin(angle) : 0);
  const depth = Math.cos(a);
  const radius = small ? 155 : 218;
  const x = Math.sin(a) * (small ? width * .66 : width * .39);
  const z = radius * depth;
  // Rotate (x, 0, z) around X and project into the stage.
  const distance = small ? 780 : 1080;
  const scale = distance / (distance + radius - z * Math.cos(-.29));
  const cx = width / 2 + x * scale;
  const cy = height * .46 - z * Math.sin(-.29) * scale * 1.55;
  const yaw = Math.atan2(Math.sin(a), Math.abs(depth));
  return {
    width: cardWidth, height: cardHeight, zIndex: 101 + Math.round(depth * 100),
    transform: `translate(${cx - cardWidth / 2}px, ${cy - cardHeight / 2}px) perspective(900px) rotateY(${yaw}rad) scale(${scale})`,
    "--face": Math.max(0, Math.min(1, (depth + .06) / .48)),
    "--shade": (1 - depth) / 2,
  } as CSSProperties;
}

export function readGallery(stage: HTMLElement) {
  const cards = Array.from(stage.querySelectorAll<HTMLElement>("[data-card]"), el => {
    const { offsetWidth: w, offsetHeight: h } = el;
    const transform = getComputedStyle(el).transform;
    return { el, w, h, x: el.offsetLeft + w / 2, y: el.offsetTop + h / 2,
      matrix: transform === "none" ? new DOMMatrix() : new DOMMatrix(transform) };
  });
  return { height: stage.getBoundingClientRect().height, cards };
}

export function animateLayout(stage: HTMLElement, before: ReturnType<typeof readGallery>) {
  const after = readGallery(stage);
  const timing = { duration: 200, easing: "cubic-bezier(.16,.72,.25,1)" };
  // Both reads precede any animation writes. The first matrix may be mid-flight.
  const animations = after.cards.map((to, i) => {
    const from = before.cards[i];
    const start = new DOMMatrix().translate(from.x - to.x, from.y - to.y)
      .multiply(from.matrix).scale(from.w / to.w, from.h / to.h);
    return to.el.animate([{ transform: start.toString() }, { transform: to.matrix.toString() }], timing);
  });
  animations.push(stage.animate([{ height: before.height + "px" }, { height: after.height + "px" }], timing));
  return animations;
}
