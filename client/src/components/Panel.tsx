import type { ReactNode } from "react";
import clsx from "clsx";
import { btnSecondary } from "../lib/ui";

interface PanelProps {
  title: string;
  action?: ReactNode;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  className?: string;
  children: ReactNode;
}

export default function Panel({ title, action, isLoading, isError, onRetry, className, children }: PanelProps) {
  return (
    <section className={clsx("rounded-xl border border-slate-200 bg-white p-6 shadow-sm", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      <div className="mt-4">
        {isLoading ? (
          <div className="h-40 animate-pulse rounded-lg bg-slate-100" />
        ) : isError ? (
          <div className="py-8 text-center">
            <p className="text-sm text-red-700">Couldn’t load this section.</p>
            {onRetry && (
              <button className={`${btnSecondary} mt-3`} onClick={onRetry}>
                Try again
              </button>
            )}
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}