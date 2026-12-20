import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Ban, Check, PackageCheck, Truck } from "lucide-react";
import clsx from "clsx";
import { useAuth } from "../../auth/AuthContext";
import { getOrder } from "../../api/orders";
import StatusBadge from "../../components/StatusBadge";
import { getErrorMessage } from "../../lib/error";
import { formatDateTime, formatPaise } from "../../lib/format";
import { ACTION_LABEL, CANCELLABLE, NEXT_STATUS, type Advance } from "../../lib/orderFlow";
import { btnDanger, btnPrimary } from "../../lib/ui";
import OrderActionModal, { type OrderAction } from "./OrderActionModal";

const ICONS = { confirmed: Check, shipped: Truck, delivered: PackageCheck } satisfies Record<Advance, unknown>;
const cardCls = "rounded-xl border border-slate-200 bg-white p-6 shadow-sm";

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const [action, setAction] = useState<OrderAction | null>(null);

  const {
    data: order,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["orders", "detail", id],
    queryFn: () => getOrder(id as string),
    enabled: !!id,
  });

  const back = (
    <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
      <ArrowLeft className="size-4" />
      Back to orders
    </Link>
  );

  if (isLoading) {
    return (
      <div>
        {back}
        <div className="mt-6 space-y-4">
          <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
          <div className="h-48 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-32 animate-pulse rounded-xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div>
        {back}
        <div className={`${cardCls} mt-6 text-center`}>
          <p className="text-sm font-medium text-red-700">{error ? getErrorMessage(error) : "Order not found"}</p>
        </div>
      </div>
    );
  }

  const next = NEXT_STATUS[order.status];
  const managerOnly = hasRole("admin", "manager");
  const canAdvance = !!next && (next !== "delivered" || managerOnly);
  const cancellable = CANCELLABLE.includes(order.status);
  const canCancel = managerOnly && cancellable;
  const NextIcon = next ? ICONS[next] : null;
  const last = order.statusHistory.length - 1;

  return (
    <div>
      {back}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-semibold tracking-tight">{order.orderNumber}</h1>
        <StatusBadge status={order.status} />
      </div>
      <p className="mt-1 text-sm text-slate-600">Placed {formatDateTime(order.createdAt)}</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={cardCls}>
            <h2 className="text-base font-semibold">Items</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Product</th>
                    <th className="px-3 py-2">Price</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="py-2 pl-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((i) => (
                    <tr key={i.productId} className="border-b border-slate-100 last:border-0">
                      <td className="py-3 pr-3">
                        <p className="font-medium">{i.name}</p>
                        <p className="font-mono text-xs text-slate-500">{i.sku}</p>
                      </td>
                      <td className="px-3 py-3 tabular-nums">{formatPaise(i.unitPricePaise)}</td>
                      <td className="px-3 py-3 tabular-nums">{i.quantity}</td>
                      <td className="py-3 pl-3 text-right tabular-nums">{formatPaise(i.lineTotalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200">
                    <td colSpan={3} className="py-3 pr-3 text-right font-medium">
                      Total
                    </td>
                    <td className="py-3 pl-3 text-right text-base font-semibold tabular-nums">
                      {formatPaise(order.totalPaise)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="text-base font-semibold">Timeline</h2>
            <ol className="relative mt-5 space-y-6 border-l border-slate-200 pl-6">
              {order.statusHistory.map((h, i) => (
                <li key={i} className="relative">
                  <span
                    className={clsx(
                      "absolute -left-[31px] top-1 size-3 rounded-full ring-4 ring-white",
                      i === last ? "bg-indigo-600" : "bg-slate-300"
                    )}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={h.to} />
                    <span className="text-xs text-slate-500">{formatDateTime(h.at)}</span>
                  </div>
                  {h.reason && <p className="mt-1.5 text-sm text-slate-600">{h.reason}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6 lg:col-span-1">
          <section className={cardCls}>
            <h2 className="text-base font-semibold">Actions</h2>
            <div className="mt-4 space-y-3">
              {canAdvance && next && NextIcon && (
                <button
                  className={`${btnPrimary} w-full`}
                  onClick={() => setAction({ kind: "advance", to: next })}
                >
                  <NextIcon className="size-4" />
                  {ACTION_LABEL[next]}
                </button>
              )}
              {canCancel && (
                <button className={`${btnDanger} w-full`} onClick={() => setAction({ kind: "cancel" })}>
                  <Ban className="size-4" />
                  Cancel order
                </button>
              )}

              {!next && (
                <p className="text-sm text-slate-600">
                  This order is {order.status}. No further actions are available.
                </p>
              )}
              {next === "delivered" && !managerOnly && (
                <p className="text-sm text-slate-600">Only a manager or admin can mark an order as delivered.</p>
              )}
              {cancellable && !managerOnly && (
                <p className="text-sm text-slate-600">Only a manager or admin can cancel an order.</p>
              )}
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="text-base font-semibold">Customer</h2>
            <p className="mt-3 text-sm font-medium">{order.customerName}</p>
            <p className="text-sm text-slate-600">{order.customerEmail}</p>
          </section>
        </aside>
      </div>

      <OrderActionModal order={order} action={action} onClose={() => setAction(null)} />
    </div>
  );
}