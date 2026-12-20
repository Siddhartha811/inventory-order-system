import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp } from "lucide-react";
import clsx from "clsx";
import Modal from "../../components/Modal";
import Pagination from "../../components/Pagination";
import { listMovements } from "../../api/inventory";
import { getErrorMessage } from "../../lib/error";
import { formatDateTime } from "../../lib/format";
import { btnSecondary } from "../../lib/ui";
import type { MovementType, Product } from "../../types/product";

const LIMIT = 10;

const LABELS: Record<MovementType, string> = {
  restock: "Restocked",
  sale: "Sold",
  cancellation_restore: "Restored (order cancelled)",
  adjustment: "Manual correction",
};

function HistoryList({ product }: { product: Product }) {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["stock-movements", product.id, page],
    queryFn: () => listMovements(product.id, { page, limit: LIMIT }),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <p className="-mt-2 mb-4 text-sm text-slate-600">
        <span className="font-medium text-slate-900">{product.name}</span> · {product.sku}
      </p>

      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      )}

      {isError && (
        <div className="py-10 text-center">
          <p className="text-sm text-red-700">{getErrorMessage(error)}</p>
          <button className={`${btnSecondary} mt-4`} onClick={() => refetch()}>
            Try again
          </button>
        </div>
      )}

      {data && data.items.length === 0 && (
        <p className="py-10 text-center text-sm text-slate-600">No stock movements yet.</p>
      )}

      <ul className="divide-y divide-slate-100">
        {data?.items.map((m) => {
          const up = m.quantityDelta > 0;
          return (
            <li key={m.id} className="flex items-start gap-3 py-3">
              <div
                className={clsx(
                  "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full",
                  up ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                )}
              >
                {up ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{LABELS[m.type]}</p>
                {m.note && (
                  <p className="mt-0.5 truncate text-sm text-slate-600" title={m.note}>
                    {m.note}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatDateTime(m.createdAt)}
                  {m.orderId && ` · Order …${m.orderId.slice(-6)}`}
                </p>
              </div>
              <div className="text-right">
                <p className={clsx("text-sm font-semibold tabular-nums", up ? "text-emerald-700" : "text-red-700")}>
                  {up ? "+" : "−"}
                  {Math.abs(m.quantityDelta)}
                </p>
                <p className="text-xs tabular-nums text-slate-500">now {m.stockAfter}</p>
              </div>
            </li>
          );
        })}
      </ul>

      {data && data.meta.total > 0 && (
        <div className="-mx-6 mt-2">
          <Pagination page={page} limit={LIMIT} total={data.meta.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}

export default function StockHistoryDrawer({
  product,
  onClose,
}: {
  product: Product | null;
  onClose: () => void;
}) {
  return (
    <Modal open={product !== null} title="Stock history" onClose={onClose} variant="drawer">
      {product && <HistoryList product={product} />}
    </Modal>
  );
}