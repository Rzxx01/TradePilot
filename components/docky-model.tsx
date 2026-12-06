"use client";

import "@google/model-viewer";
import type { ModelViewerElement } from "@google/model-viewer";
import { useEffect, useRef } from "react";

export default function DockyModel({ paused }: { paused: boolean }) {
  const viewer = useRef<ModelViewerElement>(null);
  useEffect(() => {
    const model = viewer.current;
    if (!model) return;
    function sync() {
      if (paused) model?.pause();
      else if (model?.availableAnimations.length) model.play();
    }
    model.addEventListener("load", sync);
    sync();
    return () => model.removeEventListener("load", sync);
  }, [paused]);

  return <model-viewer ref={viewer} src="/assets/mascot/docky.glb" poster="/assets/mascot/docky-wave.svg"
    alt="Docky" camera-controls="" disable-zoom="" disable-pan="" camera-orbit="0deg 75deg auto"
    touch-action="pan-y" autoplay={!paused} tabIndex={-1} />;
}
