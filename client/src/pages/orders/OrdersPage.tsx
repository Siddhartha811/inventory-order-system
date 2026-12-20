import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, ShoppingCart } from "lucide-react";
import { listOrders } from "../../api/orders";
import Pagination from "../../components/Pagination";
import StatusBadge from "../../components/StatusBadge";
import { getErrorMessage } from "../../lib/error";
import { formatDateTime, formatPaise } from "../../lib/format";
import { btnPrimary, btnSecondary, inputCls } from "../../lib/ui";
import { useDebounce } from "../../lib/useDebounce";
import { ORDER_STATUSES, type OrderStatus } from "../../types/order";

const LIMIT = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function OrdersPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [emailInput, setEmailInput] = useState("");
  const email = useDebounce(emailInput.trim().toLowerCase(), 400);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const params = {
    page,
    limit: LIMIT,
    status: status === "all" ? undefined : status,
    customerEmail: EMAIL_RE.test(email) ? email : undefined,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["orders", params],
    queryFn: () => listOrders(params),
    placeholderData: keepPreviousData,
  });

  const items = data?.items ?? [];
  const cols = 6;

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>
          <p className="mt-1 text-sm text-slate-600">Create orders and follow them through fulfilment.</p>
        </div>
        <Link to="/orders/new" className={btnPrimary}>
          <Plus className="size-4" />
          New order
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as OrderStatus | "all");
            setPage(1);
          }}
          aria-label="Filter by status"
          className={`${inputCls} w-auto capitalize`}
        >
          <option value="all">All statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          type="email"
          value={emailInput}
          onChange={(e) => {
            setEmailInput(e.target.value);
            setPage(1);
          }}
          placeholder="Customer email (exact)"
          aria-label="Filter by customer email"
          className={`${inputCls} w-64`}
        />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className={`${inputCls} w-auto`}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className={`${inputCls} w-auto`}
          />
        </label>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Placed</th>
              </tr>
            </thead>
            <tbody>
              {isLoading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    {Array.from({ length: cols }).map((__, j) => (
                      <td key={j} className="px-4 py-4">
                        <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
                      </td>
                    ))}
                  </tr>
                ))}

              {isError && (
                <tr>
                  <td colSpan={cols} className="px-4 py-12 text-center">
                    <p className="text-sm text-red-700">{getErrorMessage(error)}</p>
                    <button className={`${btnSecondary} mt-4`} onClick={() => refetch()}>
                      Try again
                    </button>
                  </td>
                </tr>
              )}

              {!isLoading && !isError && items.length === 0 && (
                <tr>
                  <td colSpan={cols} className="px-4 py-14 text-center">
                    <div className="mx-auto grid size-12 place-items-center rounded-full bg-slate-100 text-slate-500">
                      <ShoppingCart className="size-6" />
                    </div>
                    <p className="mt-3 text-sm font-medium">No orders found</p>
                    <p className="mt-1 text-sm text-slate-600">Try changing your filters, or create a new order.</p>
                  </td>
                </tr>
              )}

              {items.map((o) => {
                const units = o.items.reduce((sum, i) => sum + i.quantity, 0);
                return (
                  <tr key={o.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-3">
  <Link to={`/orders/${o.id}`} className="font-mono text-xs font-medium text-indigo-700 hover:underline">
    {o.orderNumber}
  </Link>
</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{o.customerName}</p>
                      <p className="text-xs text-slate-500">{o.customerEmail}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{units}</td>
                    <td className="px-4 py-3 tabular-nums">{formatPaise(o.totalPaise)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(o.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && data.meta.total > 0 && (
          <Pagination page={page} limit={LIMIT} total={data.meta.total} onPage={setPage} />
        )}
      </div>
    </div>
  );
}