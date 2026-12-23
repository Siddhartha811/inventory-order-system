import { useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import Badge from "../../components/Badge";
import Panel from "../../components/Panel";
import { getReconciliation } from "../../api/reports";
import { formatDateTime } from "../../lib/format";

export default function StockIntegrityCard() {
  const q = useQuery({ queryKey: ["reports", "reconciliation"], queryFn: getReconciliation, staleTime: 0 });
  const data = q.data;

  return (
    <Panel
      title="Stock integrity"
      className="mt-6"
      isLoading={q.isLoading}
      isError={q.isError}
      onRetry={() => q.refetch()}
      action={data && <span className="text-xs text-slate-500">Checked {formatDateTime(data.checkedAt)}</span>}
    >
      {data && data.productsWithDrift === 0 ? (
        <div className="flex items-center gap-4">
          <ShieldCheck className="size-9 shrink-0 text-emerald-500" />
          <div>
            <p className="text-sm font-medium">All {data.productsChecked} products match their ledger</p>
            <p className="mt-0.5 text-sm text-slate-600">
              Every stock level agrees with its full movement history.
            </p>
          </div>
        </div>
      ) : (
        data && (
          <div>
            <div className="flex items-center gap-4">
              <ShieldAlert className="size-9 shrink-0 text-red-500" />
              <div>
                <p className="text-sm font-medium">
                  {data.productsWithDrift} of {data.productsChecked} products don’t match their ledger
                </p>
                <p className="mt-0.5 text-sm text-slate-600">
                  Investigate the cause, then correct it with a stock adjustment so the fix is recorded.
                </p>
              </div>
            </div>
            <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {data.items.slice(0, 5).map((i) => (
                <li key={i.productId} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{i.name}</span>{" "}
                    <span className="font-mono text-xs text-slate-500">{i.sku}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3 tabular-nums text-slate-600">
                    stock {i.stock} · ledger {i.ledgerTotal}
                    <Badge tone="red">
                      {i.drift > 0 ? "+" : ""}
                      {i.drift}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      )}
    </Panel>
  );
}