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
    const neighbors = paths.filter(p => from.angleTo(p.from) < .045 && to.angleTo(p.to) < .045);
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
    world.width(host.clientWidth).height(host.clientHeight).backgroundColor("rgba(0,0,0,0)")
      .showAtmosphere(true).atmosphereColor("#72a7bf").atmosphereAltitude(.12)
      .hexPolygonGeoJsonGeometry(d => d).hexPolygonResolution(3).hexPolygonMargin(.34)
      .hexPolygonUseDots(true).hexPolygonAltitude(.003).hexPolygonColor(() => "#afcdd8")
      .hexPolygonsTransitionDuration(0).hexPolygonsData(GLOBE_LAND)
      .pathPoints("points").pathPointAlt(p => p[2]).pathResolution(1).pathTransitionDuration(0)
      .onPathClick(d => select(d.key)).pathsData(surfacePaths(world, arcs))
      .htmlLat("lat").htmlLng("lng").htmlAltitude(.006).htmlElement(port => {
        const marker = document.createElement("span");
        marker.className = "globe-port";
        marker.dataset.air = String(port.air);
        marker.setAttribute("aria-hidden", "true");
        if (port.active) {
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
    controls.enableZoom = false;
    controls.enablePan = false;
    world.pointOfView(pacificView, 0);
    const ports = new Map();
    for (const { pol, pod, start, end, air } of arcs) {
      ports.set(pol, { code: pol, lng: start[0], lat: start[1], air });
      ports.set(pod, { code: pod, lng: end[0], lat: end[1], air });
    }
    return {
      show(lane) {
        world.pathStroke(d => d.key === lane.key ? 2.5 : 1.45)
          .pathColor(d => d.key === lane.key ? "#fff5ba" : d.air ? "#45dcc5" : "#6eb6ff")
          .htmlElementsData([...ports.values()].map(p => ({ ...p, active: p.code === lane.pol || p.code === lane.pod })));
        world.pointOfView(lane.pod === "USNYC" ? { ...pacificView, lng: -157, lat: 54 } : pacificView, 0);
      },
      turn(dx, dy) {
        const view = world.pointOfView();
        world.pointOfView({ ...view, lat: Math.min(83, Math.max(-83, view.lat + dy)), lng: view.lng + dx }, 0);
      },
      reset() { world.pointOfView(pacificView, 0); },
      size() { world.width(host.clientWidth).height(host.clientHeight); },
      visible(value) { if (value) world.resumeAnimation(); else world.pauseAnimation(); },
      destroy() { world._destructor(); },
    };
  } catch (error) {
    world._destructor();
    throw error;
  }
}
