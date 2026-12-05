// The two classic scripts are the locally licensed Globe.gl build and its land polygons.
const scripts = new Map();
function loadScript(file) {
  if (!scripts.has(file)) {
    const script = document.createElement("script");
    scripts.set(file, new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = () => { scripts.delete(file); script.remove(); reject(new Error(file)); };
      script.src = "/assets/" + file;
      document.head.append(script);
    }));
  }
  return scripts.get(file);
}

export function loadGlobe() {
  return Promise.all([loadScript("globe.gl.min.js"), loadScript("globe-land.js")]);
}

const pacificView = { lat: 36, lng: 178, altitude: 2.04 };

// Sample on the sphere so long Pacific lanes stay above the surface.
// Nearby services diverge midway, retaining their exact terminal coordinates.
function surfacePaths(world, lanes) {
  const direction = ([lng, lat]) => world.camera().position.clone().copy(world.getCoords(lat, lng)).normalize();
  const paths = lanes.map(lane => ({ lane, from: direction(lane.start), to: direction(lane.end) }));
  return paths.map(path => {
    const { lane, from, to } = path;
    const neighbors = paths.filter(p => from.angleTo(p.from) < .045 && to.angleTo(p.to) < .045)
      .sort((a, b) => Number(a.lane.air) - Number(b.lane.air) || a.lane.key.localeCompare(b.lane.key));
    const offset = (neighbors.indexOf(path) - (neighbors.length - 1) / 2) * .034;
    const normal = from.clone().cross(to).normalize();
    const angle = from.angleTo(to);
    const steps = Math.max(2, Math.ceil(angle * 180 / Math.PI));
    const points = Array.from({ length: steps + 1 }, (_, index) => {
      const t = index / steps, bend = Math.sin(t * Math.PI);
      const position = from.clone().multiplyScalar(Math.sin((1 - t) * angle))
        .addScaledVector(to, Math.sin(t * angle)).normalize().addScaledVector(normal, offset * bend).normalize();
      const { lat, lng } = world.toGeoCoords(position);
      return [lat, lng, .005 + (lane.air ? .013 * bend : 0)];
    });
    return { ...lane, points };
  });
}

/** @param {HTMLElement} host @param {WebGL2RenderingContext} context
 * @param {import("./route-network").Lane[]} lanes @param {(key: string) => void} select */
export function createGlobe(host, context, lanes, select) {
  const world = new window.Globe(host, {
    animateIn: false, rendererConfig: { canvas: context.canvas, context, alpha: true, antialias: true },
  });
  try {
    const arcs = lanes.filter(lane => lane.start && lane.end);
    const paths = surfacePaths(world, arcs);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let selected, inertia = 0, drag = null, suppressClickUntil = 0;
    const stop = () => { cancelAnimationFrame(inertia); inertia = 0; };
    function turn(dx, dy) {
      const view = world.pointOfView();
      world.pointOfView({ ...view, lat: Math.min(83, Math.max(-83, view.lat + dy)), lng: view.lng + dx }, 0);
    }
    function down(e) {
      if (!e.isPrimary || e.button !== 0) return;
      stop();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, moved: false, vx: 0, vy: 0 };
    }
    function move(e) {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        if (e.pointerType === "touch" && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        drag.moved = true;
        host.setPointerCapture(e.pointerId);
      }
      const scale = 125 / Math.min(host.clientWidth, host.clientHeight);
      const dt = Math.max(8, e.timeStamp - drag.time);
      turn(-dx * scale, dy * scale);
      Object.assign(drag, { x: e.clientX, y: e.clientY, time: e.timeStamp, vx: -dx * scale / dt, vy: dy * scale / dt });
    }
    function release(e) {
      if (drag?.id !== e.pointerId) return;
      const d = drag;
      drag = null;
      if (!d.moved) return;
      suppressClickUntil = performance.now() + 220;
      if (e.type !== "pointerup" || reduced.matches || e.timeStamp - d.time > 90) return;
      let last = performance.now();
      function coast(now) {
        const dt = Math.min(now - last, 40), decay = Math.exp(-dt / 145);
        last = now;
        d.vx *= decay;
        d.vy *= decay;
        turn(d.vx * dt, d.vy * dt);
        if (Math.hypot(d.vx, d.vy) > .002) inertia = requestAnimationFrame(coast);
      }
      inertia = requestAnimationFrame(coast);
    }
    function paint() {
      stop();
      const active = paths.find(p => p.key === selected?.key);
      const layers = paths.flatMap(p => [{ ...p, halo: true }, p]);
      if (active && !reduced.matches) layers.push({ ...active, pulse: true });
      world.pathsData(layers)
        .pathStroke(p => p.halo ? 5 : p.pulse ? 3 : p === active ? 1.9 : 1.35)
        .pathColor(p => {
          if (p.halo) return p.air ? "rgba(47,231,196,.09)" : "rgba(99,177,255,.11)";
          if (p.pulse) return "#ffffff";
          return p === active ? (p.air ? "#abfff0" : "#c5eaff") : (p.air ? "#43d7bc" : "#68b1ff");
        });
    }
    world.width(host.clientWidth).height(host.clientHeight).backgroundColor("rgba(0,0,0,0)")
      .showAtmosphere(true).atmosphereColor("#72a7bf").atmosphereAltitude(.12)
      .hexPolygonGeoJsonGeometry(d => d).hexPolygonResolution(3).hexPolygonMargin(.34)
      .hexPolygonUseDots(true).hexPolygonAltitude(.003).hexPolygonColor(() => "#afcdd8")
      .hexPolygonsTransitionDuration(0).hexPolygonsData(GLOBE_LAND)
      .pathPoints("points").pathPointAlt(p => p[2]).pathResolution(1).pathTransitionDuration(0)
      .pathDashLength(p => p.pulse ? .012 : 1).pathDashGap(p => p.pulse ? .988 : 0)
      .pathDashAnimateTime(p => p.pulse ? 3600 : 0).pathLabel(p => p.pol + " → " + p.pod)
      .onPathClick(d => { if (!drag?.moved && performance.now() >= suppressClickUntil) select(d.key); })
      .htmlLat("lat").htmlLng("lng").htmlAltitude(.006).htmlElement(port => {
        const marker = document.createElement("span");
        marker.className = "globe-port";
        marker.dataset.air = String(port.air);
        marker.setAttribute("aria-hidden", "true");
        if (port.active) {
          marker.classList.add("selected");
          const label = document.createElement("b");
          label.textContent = port.code;
          marker.append(label);
        }
        return marker;
      });
    const material = world.globeMaterial();
    material.color.set("#244760");
    material.shininess = 9;
    world.renderer().setPixelRatio(Math.min(devicePixelRatio, 1.65));
    const controls = world.controls();
    controls.enabled = false;
    world.pointOfView(pacificView, 0);
    const ports = new Map();
    for (const { pol, pod, start, end, air } of arcs) {
      ports.set(pol, { code: pol, lng: start[0], lat: start[1], air });
      ports.set(pod, { code: pod, lng: end[0], lat: end[1], air });
    }
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    host.addEventListener("pointerdown", down, options);
    host.addEventListener("pointermove", move, options);
    window.addEventListener("pointerup", release, options);
    host.addEventListener("pointercancel", release, options);
    host.addEventListener("lostpointercapture", release, options);
    reduced.addEventListener("change", paint, options);
    return {
      show(lane) {
        selected = lane;
        paint();
        world.htmlElementsData([...ports.values()].map(p => ({ ...p, active: p.code === lane.pol || p.code === lane.pod })));
        world.pointOfView(lane.pod === "USNYC" ? { ...pacificView, lng: -157, lat: 54 } : pacificView, 0);
      },
      turn(dx, dy) { stop(); turn(dx, dy); },
      reset() { stop(); world.pointOfView(pacificView, 0); },
      size() { world.width(host.clientWidth).height(host.clientHeight); },
      visible(value) { if (value) world.resumeAnimation(); else { stop(); world.pauseAnimation(); } },
      destroy() { stop(); listeners.abort(); world._destructor(); },
    };
  } catch (error) {
    world._destructor();
    throw error;
  }
}
