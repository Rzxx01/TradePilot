import type { DetailedHTMLProps, HTMLAttributes } from "react";
import type { ModelViewerElement } from "@google/model-viewer";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "model-viewer": DetailedHTMLProps<HTMLAttributes<ModelViewerElement>, ModelViewerElement> & {
        src: string;
        poster: string;
        alt: string;
        "camera-controls"?: "";
        "disable-zoom"?: "";
        "disable-pan"?: "";
        "camera-orbit"?: string;
        "environment-image"?: "neutral";
        exposure?: number;
        "interaction-prompt"?: "none";
        "touch-action"?: "pan-y";
        autoplay?: boolean;
      };
    }
  }
}
