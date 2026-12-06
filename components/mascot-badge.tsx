import Image from "next/image";

export type DockyPose = "carry" | "wave" | "scan" | "alert" | "cheer";

const pixels = { sm: 26, md: 44, lg: 76 };

export function MascotBadge({ pose, size = "sm", bubble, animate = false }: {
  pose: DockyPose;
  size?: keyof typeof pixels;
  bubble?: string;
  animate?: boolean;
}) {
  return <span className="mascot-badge" data-docky={pose} data-animate={animate || undefined}>
    <Image src={`/assets/mascot/docky-${pose}.svg`} width={pixels[size]} height={pixels[size]}
      alt="" unoptimized loading="eager" />
    {bubble && <span className="mascot-bubble">{bubble}</span>}
  </span>;
}
