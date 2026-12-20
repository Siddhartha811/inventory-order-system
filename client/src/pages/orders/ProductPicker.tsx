import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { listProducts } from "../../api/products";
import { formatPaise } from "../../lib/format";
import { inputCls } from "../../lib/ui";
import { useDebounce } from "../../lib/useDebounce";
import type { Product } from "../../types/product";

export default function ProductPicker({ onPick }: { onPick: (p: Product) => void }) {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const search = useDebounce(input.trim(), 250);

  const { data } = useQuery({
    queryKey: ["products", "picker", search],
    queryFn: () => listProducts({ page: 1, limit: 8, search: search || undefined, isActive: true }),
    enabled: open,
    placeholderData: keepPreviousData,
  });

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder="Search products by name or SKU to add"
        aria-label="Search products to add"
        className={`${inputCls} pl-9`}
      />

      {open && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-20 mt-2 max-h-80 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
        >
          {data && data.items.length === 0 && (
            <p className="px-3 py-4 text-center text-sm text-slate-600">No matching products</p>
          )}
          {data?.items.map((p) => {
            const out = p.stock === 0;
            return (
              <button
                key={p.id}
                type="button"
                disabled={out}
                onClick={() => {
                  onPick(p);
                  setInput("");
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block font-mono text-xs text-slate-500">{p.sku}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block tabular-nums">{formatPaise(p.pricePaise)}</span>
                  <span className={out ? "block text-xs text-red-600" : "block text-xs text-slate-500"}>
                    {out ? "Out of stock" : `${p.stock} in stock`}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}