import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import clsx from "clsx";

const VARIANTS = {
  center: "m-auto w-full max-w-lg rounded-2xl",
  drawer: "my-0 ml-auto mr-0 h-dvh max-h-dvh w-full max-w-md overflow-y-auto rounded-none",
  drawerLeft: "my-0 ml-0 mr-auto h-dvh max-h-dvh w-full max-w-xs overflow-y-auto rounded-none",
} as const;

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  variant?: keyof typeof VARIANTS;
}

export default function Modal({ open, title, onClose, children, variant = "center" }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={clsx("p-0 shadow-xl backdrop:bg-slate-900/40", VARIANTS[variant])}
    >
      {open && (
        <div className="p-6">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            <button
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="size-5" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}