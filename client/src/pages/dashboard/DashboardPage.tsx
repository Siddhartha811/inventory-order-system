import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, IndianRupee, PackageX, ShoppingCart, Warehouse } from "lucide-react";
import clsx from "clsx";
import Badge from "../../components/Badge";
import Panel from "../../components/Panel";
import StatCard from "../../components/StatCard";
import StockIntegrityCard from "./StockIntegrityCard";
import StatusBadge from "../../components/StatusBadge";
import {
  getLowStock,
  getOrdersByStatus,
  getSalesSummary,
  getTopProducts,
  getValuation,
} from "../../api/reports";
import { dayStartIso, lastDays, shortDate } from "../../lib/dates";
import { formatCompactPaise, formatPaise } from "../../lib/format";
import type { OrderStatus } from "../../types/order";

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

const BAR: Record<OrderStatus, string> = {
  pending: "bg-amber-400",
  confirmed: "bg-blue-500",
  shipped: "bg-indigo-500",
  delivered: "bg-emerald-500",
  cancelled: "bg-red-400",
};

export default function DashboardPage() {
  const [days, setDays] = useState<Range>(30);
  const range = useMemo(() => {
    const keys = lastDays(days);
    return { keys, from: dayStartIso(keys[0]) };
  }, [days]);

  // staleTime 0: a dashboard should always refetch when you open it
  const sales = useQuery({
    queryKey: ["reports", "sales", range.from],
    queryFn: () => getSalesSummary({ from: range.from, groupBy: "day" }),
    staleTime: 0,
  });
  const top = useQuery({
    queryKey: ["reports", "top", range.from],
    queryFn: () => getTopProducts({ from: range.from, limit: 5 }),
    staleTime: 0,
  });
  const byStatus = useQuery({
    queryKey: ["reports", "status", range.from],
    queryFn: () => getOrdersByStatus({ from: range.from }),
    staleTime: 0,
  });
  const lowStock = useQuery({ queryKey: ["reports", "low-stock"], queryFn: getLowStock, staleTime: 0 });
  const valuation = useQuery({ queryKey: ["reports", "valuation"], queryFn: getValuation, staleTime: 0 });

  const chartData = useMemo(() => {
    const byDay = new Map((sales.data?.series ?? []).map((r) => [r.period, r] as const));
    return range.keys.map((k) => ({
      period: k,
      revenuePaise: byDay.get(k)?.revenuePaise ?? 0,
    }));
  }, [sales.data, range.keys]);

  const totals = sales.data?.totals;
  const avg = totals && totals.orders > 0 ? Math.round(totals.revenuePaise / totals.orders) : 0;
  const statusTotal = (byStatus.data ?? []).reduce((s, r) => s + r.count, 0);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">Sales and inventory at a glance. Cancelled orders are excluded from revenue.</p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1 shadow-sm" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setDays(r)}
              aria-pressed={days === r}
              className={clsx(
                "rounded-md px-3 py-1.5 text-sm font-medium transition",
                days === r ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
              )}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Revenue"
          icon={IndianRupee}
          loading={sales.isLoading}
          value={formatPaise(totals?.revenuePaise ?? 0)}
          sub={`Avg order ${formatPaise(avg)}`}
        />
        <StatCard
          label="Orders"
          icon={ShoppingCart}
          tone="emerald"
          loading={sales.isLoading}
          value={String(totals?.orders ?? 0)}
          sub={`${totals?.itemsSold ?? 0} units sold`}
        />
        <StatCard
          label="Inventory value"
          icon={Warehouse}
          tone="amber"
          loading={valuation.isLoading}
          value={formatPaise(valuation.data?.totalValuePaise ?? 0)}
          sub={`${valuation.data?.totalUnits ?? 0} units · at selling price`}
        />
        <StatCard
          label="Low stock products"
          icon={PackageX}
          tone="red"
          loading={lowStock.isLoading}
          value={String(lowStock.data?.length ?? 0)}
          sub="At or below reorder level"
        />
      </div>

            <StockIntegrityCard />

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Panel
          title="Revenue by day"
          className="xl:col-span-2"
          isLoading={sales.isLoading}
          isError={sales.isError}
          onRetry={() => sales.refetch()}
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="period"
                  tickFormatter={(v) => shortDate(String(v))}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={28}
                  tick={{ fontSize: 12, fill: "#64748b" }}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactPaise(Number(v))}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                  tick={{ fontSize: 12, fill: "#64748b" }}
                />
                <Tooltip
                  formatter={(value) => formatPaise(Number(value))}
                  labelFormatter={(label) => shortDate(String(label))}
                  contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }}
                />
                <Area
                  type="monotone"
                  dataKey="revenuePaise"
                  name="Revenue"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  fill="url(#rev)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Orders by status"
          isLoading={byStatus.isLoading}
          isError={byStatus.isError}
          onRetry={() => byStatus.refetch()}
        >
          <ul className="space-y-4">
            {(byStatus.data ?? []).map((r) => (
              <li key={r.status}>
                <div className="flex items-center justify-between text-sm">
                  <StatusBadge status={r.status} />
                  <span className="font-medium tabular-nums">{r.count}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={clsx("h-full rounded-full", BAR[r.status])}
                    style={{ width: `${statusTotal ? (r.count / statusTotal) * 100 : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel
          title="Top products"
          isLoading={top.isLoading}
          isError={top.isError}
          onRetry={() => top.refetch()}
        >
          {top.data && top.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-600">No sales in this period.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Product</th>
                  <th className="px-3 py-2">Units</th>
                  <th className="py-2 pl-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {top.data?.map((p) => (
                  <tr key={p.productId} className="border-b border-slate-100 last:border-0">
                    <td className="py-3 pr-3">
                      <p className="font-medium">{p.name}</p>
                      <p className="font-mono text-xs text-slate-500">{p.sku}</p>
                    </td>
                    <td className="px-3 py-3 tabular-nums">{p.unitsSold}</td>
                    <td className="py-3 pl-3 text-right tabular-nums">{formatPaise(p.revenuePaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel
          title="Needs restocking"
          isLoading={lowStock.isLoading}
          isError={lowStock.isError}
          onRetry={() => lowStock.refetch()}
          action={
            <Link to="/products" className="text-sm font-medium text-indigo-700 hover:underline">
              View products
            </Link>
          }
        >
          {lowStock.data && lowStock.data.length === 0 ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="mx-auto size-8 text-emerald-500" />
              <p className="mt-2 text-sm text-slate-600">All stocked up. Nothing is below its reorder level.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lowStock.data?.slice(0, 5).map((p) => (
                <li key={p.productId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="font-mono text-xs text-slate-500">{p.sku}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-sm tabular-nums text-slate-600">
                      {p.stock} / {p.reorderLevel}
                    </span>
                    <Badge tone={p.stock === 0 ? "red" : "amber"}>{p.stock === 0 ? "Out" : "Low"}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}