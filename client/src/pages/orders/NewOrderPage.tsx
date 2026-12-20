import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import Field from "../../components/Field";
import { createOrder, type CreateOrderInput } from "../../api/orders";
import { getErrorMessage } from "../../lib/error";
import { formatPaise } from "../../lib/format";
import { btnPrimary, inputCls } from "../../lib/ui";
import type { Product } from "../../types/product";
import ProductPicker from "./ProductPicker";

const schema = z.object({
  customerName: z.string().trim().min(2, "At least 2 characters").max(120, "At most 120 characters"),
  customerEmail: z.string().trim().min(1, "Email is required").email("Enter a valid email"),
});
type FormValues = z.infer<typeof schema>;

interface Line {
  product: Product;
  quantity: number;
}

const qtyCls =
  "w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm tabular-nums outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";
const cardCls = "rounded-xl border border-slate-200 bg-white p-6 shadow-sm";

export default function NewOrderPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [lines, setLines] = useState<Line[]>([]);
  const [linesError, setLinesError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  // One idempotency key per distinct cart. Retrying the same cart reuses the key;
  // changing the cart gets a new one (the server rejects a key reused with a different body).
  const attemptRef = useRef<{ key: string; signature: string } | null>(null);
  const keyFor = (signature: string) => {
    if (!attemptRef.current || attemptRef.current.signature !== signature) {
      attemptRef.current = { key: crypto.randomUUID(), signature };
    }
    return attemptRef.current.key;
  };

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { customerName: "", customerEmail: "" } });

  const addProduct = (p: Product) => {
    setLinesError(null);
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === p.id);
      if (existing) {
        return prev.map((l) =>
          l.product.id === p.id ? { ...l, quantity: Math.min(l.quantity + 1, p.stock) } : l
        );
      }
      return [...prev, { product: p, quantity: 1 }];
    });
  };

  const setQty = (id: string, q: number) =>
    setLines((prev) =>
      prev.map((l) =>
        l.product.id === id ? { ...l, quantity: Math.max(1, Math.min(q || 1, l.product.stock)) } : l
      )
    );

  const removeLine = (id: string) => setLines((prev) => prev.filter((l) => l.product.id !== id));

  const units = lines.reduce((s, l) => s + l.quantity, 0);
  const total = lines.reduce((s, l) => s + l.product.pricePaise * l.quantity, 0);

  const mutation = useMutation({
    mutationFn: ({ input, key }: { input: CreateOrderInput; key: string }) => createOrder(input, key),
    onSuccess: ({ order, replayed }) => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      toast.success(replayed ? `Order ${order.orderNumber} was already placed` : `Order ${order.orderNumber} placed`);
      navigate(`/orders/${order.id}`);
    },
    onError: (err) => setServerError(getErrorMessage(err)),
  });

  const onSubmit = handleSubmit((values) => {
    setServerError(null);
    if (lines.length === 0) {
      setLinesError("Add at least one product to the order");
      return;
    }
    const input: CreateOrderInput = {
      customerName: values.customerName,
      customerEmail: values.customerEmail,
      items: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
    };
    mutation.mutate({ input, key: keyFor(JSON.stringify(input)) });
  });

  return (
    <div>
      <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" />
        Back to orders
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">New order</h1>

      <form onSubmit={onSubmit} noValidate className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={cardCls}>
            <h2 className="text-base font-semibold">Customer</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="customerName" error={errors.customerName?.message}>
                <input id="customerName" autoComplete="off" className={inputCls} {...register("customerName")} />
              </Field>
              <Field label="Email" htmlFor="customerEmail" error={errors.customerEmail?.message}>
                <input
                  id="customerEmail"
                  type="email"
                  autoComplete="off"
                  className={inputCls}
                  {...register("customerEmail")}
                />
              </Field>
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="text-base font-semibold">Items</h2>
            <div className="mt-4">
              <ProductPicker onPick={addProduct} />
            </div>

            {lines.length === 0 ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">
                No products added yet. Search above to add items.
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Product</th>
                      <th className="px-3 py-2">Price</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="py-2 pl-3">
                        <span className="sr-only">Remove</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.product.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 pr-3">
                          <p className="font-medium">{l.product.name}</p>
                          <p className="font-mono text-xs text-slate-500">{l.product.sku}</p>
                        </td>
                        <td className="px-3 py-3 tabular-nums">{formatPaise(l.product.pricePaise)}</td>
                        <td className="px-3 py-3">
                          <input
                            type="number"
                            min={1}
                            max={l.product.stock}
                            value={l.quantity}
                            onChange={(e) => setQty(l.product.id, Number(e.target.value))}
                            aria-label={`Quantity for ${l.product.name}`}
                            className={qtyCls}
                          />
                          <p className="mt-1 text-xs text-slate-500">max {l.product.stock}</p>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {formatPaise(l.product.pricePaise * l.quantity)}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeLine(l.product.id)}
                            aria-label={`Remove ${l.product.name}`}
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {linesError && <p className="mt-3 text-sm text-red-600">{linesError}</p>}
          </section>
        </div>

        <aside className="lg:col-span-1">
          <div className={`${cardCls} space-y-4 lg:sticky lg:top-8`}>
            <h2 className="text-base font-semibold">Summary</h2>

            {serverError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                {serverError}
              </div>
            )}

            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-600">Products</dt>
                <dd className="tabular-nums">{lines.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Units</dt>
                <dd className="tabular-nums">{units}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                <dt className="font-medium">Total</dt>
                <dd className="text-xl font-semibold tabular-nums">{formatPaise(total)}</dd>
              </div>
            </dl>

            <button type="submit" disabled={mutation.isPending} className={`${btnPrimary} w-full`}>
              {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
              Place order
            </button>
            <p className="text-xs leading-relaxed text-slate-500">
              Safe to retry: submitting the same order twice never creates a duplicate. The final total is calculated by
              the server.
            </p>
          </div>
        </aside>
      </form>
    </div>
  );
}