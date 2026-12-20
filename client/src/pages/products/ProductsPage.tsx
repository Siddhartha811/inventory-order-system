import { useState, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, History, Loader2, Package, Pencil, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { archiveProduct, listProducts } from "../../api/products";
import Badge from "../../components/Badge";
import Modal from "../../components/Modal";
import Pagination from "../../components/Pagination";
import { getErrorMessage } from "../../lib/error";
import { formatPaise } from "../../lib/format";
import { btnDanger, btnPrimary, btnSecondary, inputCls } from "../../lib/ui";
import { useDebounce } from "../../lib/useDebounce";
import type { Product } from "../../types/product";
import ProductFormModal from "./ProductFormModal";
import clsx from "clsx";
import AdjustStockModal from "./AdjustStockModal";
import StockHistoryDrawer from "./StockHistoryDrawer";

const LIMIT = 10;
type StatusFilter = "active" | "archived" | "all";

function StockCell({ p }: { p: Product }) {
  if (!p.isActive) return <span className="text-slate-500">{p.stock}</span>;
  if (p.stock === 0) {
    return (
      <div className="flex items-center gap-2">
        <span className="font-medium text-red-700">0</span>
        <Badge tone="red">Out of stock</Badge>
      </div>
    );
  }
  if (p.stock <= p.reorderLevel) {
    return (
      <div className="flex items-center gap-2">
        <span className="font-medium text-amber-700">{p.stock}</span>
        <Badge tone="amber">Low</Badge>
      </div>
    );
  }
  return <span>{p.stock}</span>;
}

function IconButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={clsx(
        "rounded-lg p-2 text-slate-500 transition",
        danger ? "hover:bg-red-50 hover:text-red-700" : "hover:bg-slate-100 hover:text-slate-900"
      )}
    >
      {children}
    </button>
  );
}

export default function ProductsPage() {
  const { hasRole } = useAuth();
  const canWrite = hasRole("admin", "manager");
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounce(searchInput.trim(), 300);
  const [status, setStatus] = useState<StatusFilter>("active");
  const [lowOnly, setLowOnly] = useState(false);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [archiving, setArchiving] = useState<Product | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [historyFor, setHistoryFor] = useState<Product | null>(null);

  const params = {
    page,
    limit: LIMIT,
    search: search || undefined,
    isActive: status === "all" ? undefined : status === "active",
    lowStock: lowOnly || undefined,
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["products", params],
    queryFn: () => listProducts(params),
    placeholderData: keepPreviousData,
  });

  const archiveMut = useMutation({
    mutationFn: (id: string) => archiveProduct(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product archived");
      setArchiving(null);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const cols = canWrite ? 6 : 5;
  const items = data?.items ?? [];

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
          <p className="mt-1 text-sm text-slate-600">Manage your catalogue and keep an eye on stock levels.</p>
        </div>
        {canWrite && (
          <button className={btnPrimary} onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New product
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name or SKU"
            aria-label="Search products"
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as StatusFilter);
            setPage(1);
          }}
          aria-label="Filter by status"
          className={`${inputCls} w-auto`}
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={lowOnly}
            onChange={(e) => {
              setLowOnly(e.target.checked);
              setPage(1);
            }}
            className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Low stock only
        </label>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3">Status</th>
                {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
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
                      <Package className="size-6" />
                    </div>
                    <p className="mt-3 text-sm font-medium">No products found</p>
                    <p className="mt-1 text-sm text-slate-600">Try changing your search or filters.</p>
                  </td>
                </tr>
              )}

              {items.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.sku}</td>
                  <td className="px-4 py-3 font-medium">{p.name}</td>
                  <td className="px-4 py-3 tabular-nums">{formatPaise(p.pricePaise)}</td>
                  <td className="px-4 py-3 tabular-nums">
                    <StockCell p={p} />
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={p.isActive ? "green" : "slate"}>{p.isActive ? "Active" : "Archived"}</Badge>
                  </td>
                  {canWrite && (
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <IconButton label="Stock history" onClick={() => setHistoryFor(p)}>
                          <History className="size-4" />
                        </IconButton>
                        {p.isActive && (
                          <>
                            <IconButton label="Adjust stock" onClick={() => setAdjusting(p)}>
                              <SlidersHorizontal className="size-4" />
                            </IconButton>
                            <IconButton label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                              <Pencil className="size-4" />
                            </IconButton>
                            <IconButton label={`Archive ${p.name}`} danger onClick={() => setArchiving(p)}>
                              <Archive className="size-4" />
                            </IconButton>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && data.meta.total > 0 && (
          <Pagination page={page} limit={LIMIT} total={data.meta.total} onPage={setPage} />
        )}
      </div>

      <ProductFormModal
        open={creating || editing !== null}
        product={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />

      <AdjustStockModal product={adjusting} onClose={() => setAdjusting(null)} />
      <StockHistoryDrawer product={historyFor} onClose={() => setHistoryFor(null)} />

      <Modal open={archiving !== null} title="Archive product?" onClose={() => setArchiving(null)}>
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-900">{archiving?.name}</span> will no longer be available for new
          orders. Existing orders and history are kept.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button className={btnSecondary} onClick={() => setArchiving(null)}>
            Cancel
          </button>
          <button
            className={btnDanger}
            disabled={archiveMut.isPending}
            onClick={() => archiving && archiveMut.mutate(archiving.id)}
          >
            {archiveMut.isPending && <Loader2 className="size-4 animate-spin" />}
            Archive
          </button>
        </div>
      </Modal>
    </div>
  );
}