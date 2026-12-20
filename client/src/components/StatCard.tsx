import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

const TONES = {
  indigo: "bg-indigo-50 text-indigo-600",
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  red: "bg-red-50 text-red-600",
} as const;

interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  tone?: keyof typeof TONES;
  loading?: boolean;
}

export default function StatCard({ label, value, sub, icon: Icon, tone = "indigo", loading }: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <div className={clsx("grid size-9 place-items-center rounded-lg", TONES[tone])}>
          <Icon className="size-[18px]" />
        </div>
      </div>
      {loading ? (
        <div className="mt-3 space-y-2">
          <div className="h-8 w-32 animate-pulse rounded bg-slate-200" />
          <div className="h-3 w-20 animate-pulse rounded bg-slate-100" />
        </div>
      ) : (
        <>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
          {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
        </>
      )}
    </div>
  );
}