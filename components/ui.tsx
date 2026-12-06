"use client";

import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";

export function MainContent({ children }: { children: ReactNode }) {
  const isHome = usePathname() === "/";
  return <main id="main-content" tabIndex={-1} className={isHome ? "home-view" : "workspace"}>{children}</main>;
}

export function Button({
  className, variant = "primary", size = "md", type = "button", ...props
}: ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
}) {
  return <button {...props} type={type} className={`button button-${variant} button-${size} ${className ?? ""}`} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={`panel ${className ?? ""}`} />;
}

export function Badge({
  className, tone = "neutral", ...props
}: ComponentProps<"span"> & { tone?: "neutral" | "accent" | "warning" | "danger" | "info" }) {
  return <span {...props} className={`badge badge-${tone} ${className ?? ""}`} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={`input ${className ?? ""}`} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} className={`input textarea ${className ?? ""}`} />;
}

export function Tabs<T extends string>({ value, onChange, items, label }: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: ReactNode }[];
  label?: string;
}) {
  const tabs = useRef<HTMLDivElement>(null);
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={tabs}>
      {items.map((item, index) => (
        <button key={item.value} type="button" role="tab" aria-selected={item.value === value}
          tabIndex={item.value === value ? 0 : -1} onClick={() => onChange(item.value)}
          onKeyDown={(event) => {
            const nextIndex = {
              ArrowRight: (index + 1) % items.length, ArrowLeft: (index - 1 + items.length) % items.length,
              Home: 0, End: items.length - 1,
            }[event.key];
            if (nextIndex === undefined) return;
            event.preventDefault();
            onChange(items[nextIndex].value);
            tabs.current?.querySelectorAll("button")[nextIndex]?.focus();
          }}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({ open, onClose, title, children, className }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) element?.showModal();
    if (!open && element?.open) element.close();
  }, [open]);
  return (
    <dialog ref={dialog} className={`dialog ${className ?? ""}`} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="panel-heading">
        <h2 id={titleId}>{title}</h2>
        <Button variant="ghost" size="sm" onClick={onClose} title="关闭" aria-label="关闭"><X size={17} /></Button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}
