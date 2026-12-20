import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import clsx from "clsx";
import Modal from "../../components/Modal";
import Field from "../../components/Field";
import { adjustStock } from "../../api/inventory";
import { getErrorMessage } from "../../lib/error";
import { btnPrimary, btnSecondary, inputCls } from "../../lib/ui";
import type { Product } from "../../types/product";

const MODES = [
  { value: "restock", title: "Restock", hint: "Goods received" },
  { value: "increase", title: "Increase", hint: "Count correction" },
  { value: "decrease", title: "Decrease", hint: "Damaged or lost" },
] as const;

const makeSchema = (stock: number) =>
  z
    .object({
      mode: z.enum(["restock", "increase", "decrease"]),
      quantity: z.string().trim().regex(/^[1-9]\d*$/, "Enter a whole number, 1 or more"),
      note: z.string().trim().max(300, "At most 300 characters"),
    })
    .superRefine((v, ctx) => {
      const needsNote = v.mode !== "restock";
      if (v.note.length < 3 && (needsNote || v.note.length > 0)) {
        ctx.addIssue({
          code: "custom",
          path: ["note"],
          message: needsNote ? "A reason is required (at least 3 characters)" : "At least 3 characters",
        });
      }
      if (v.mode === "decrease" && /^[1-9]\d*$/.test(v.quantity) && Number(v.quantity) > stock) {
        ctx.addIssue({ code: "custom", path: ["quantity"], message: `Only ${stock} in stock` });
      }
    });

type FormValues = z.infer<ReturnType<typeof makeSchema>>;

function AdjustForm({ product, onClose }: { product: Product; onClose: () => void }) {
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const schema = useMemo(() => makeSchema(product.stock), [product.stock]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { mode: "restock", quantity: "", note: "" },
  });

  const mode = watch("mode");
  const qty = Number(watch("quantity"));
  const delta = Number.isInteger(qty) && qty > 0 ? (mode === "decrease" ? -qty : qty) : 0;
  const preview = product.stock + delta;

  const mutation = useMutation({
    mutationFn: (v: FormValues) =>
      adjustStock(product.id, {
        type: v.mode === "restock" ? "restock" : "adjustment",
        quantityDelta: v.mode === "decrease" ? -Number(v.quantity) : Number(v.quantity),
        note: v.note || undefined,
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["stock-movements", product.id] });
      toast.success(`Stock updated: ${r.stockBefore} → ${r.stockAfter}`);
      onClose();
    },
    onError: (err) => setServerError(getErrorMessage(err)),
  });

  const onSubmit = handleSubmit((values) => {
    setServerError(null);
    mutation.mutate(values);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <p className="text-sm text-slate-600">
        <span className="font-medium text-slate-900">{product.name}</span> · {product.sku}
      </p>

      {serverError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          {serverError}
        </div>
      )}

      <fieldset>
        <legend className="mb-1.5 block text-sm font-medium text-slate-700">Type</legend>
        <div className="grid grid-cols-3 gap-3">
          {MODES.map((m) => (
            <label key={m.value} className="cursor-pointer">
              <input type="radio" value={m.value} className="peer sr-only" {...register("mode")} />
              <div className="rounded-lg border border-slate-300 p-3 text-center transition peer-checked:border-indigo-600 peer-checked:bg-indigo-50 peer-checked:ring-2 peer-checked:ring-indigo-200 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-400">
                <p className="text-sm font-medium">{m.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">{m.hint}</p>
              </div>
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="Quantity" htmlFor="quantity" error={errors.quantity?.message}>
        <input id="quantity" inputMode="numeric" className={inputCls} placeholder="10" {...register("quantity")} />
      </Field>

      <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm">
        <span className="text-slate-600">Stock after change</span>
        <span className="font-semibold tabular-nums">
          {product.stock} →{" "}
          <span className={clsx(preview < 0 ? "text-red-600" : delta !== 0 && "text-indigo-700")}>{preview}</span>
        </span>
      </div>

      <Field
        label={mode === "restock" ? "Note (optional)" : "Reason"}
        htmlFor="note"
        error={errors.note?.message}
      >
        <textarea
          id="note"
          rows={3}
          className={inputCls}
          placeholder={mode === "restock" ? "e.g. Supplier delivery PO-1042" : "e.g. Damaged in storage"}
          {...register("note")}
        />
      </Field>

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={mutation.isPending} className={btnPrimary}>
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          Update stock
        </button>
      </div>
    </form>
  );
}

export default function AdjustStockModal({
  product,
  onClose,
}: {
  product: Product | null;
  onClose: () => void;
}) {
  return (
    <Modal open={product !== null} title="Adjust stock" onClose={onClose}>
      {product && <AdjustForm product={product} onClose={onClose} />}
    </Modal>
  );
}