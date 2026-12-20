import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import Modal from "../../components/Modal";
import Field from "../../components/Field";
import { createProduct, updateProduct } from "../../api/products";
import { getErrorMessage } from "../../lib/error";
import { paiseToRupees, rupeesToPaise } from "../../lib/format";
import { btnPrimary, btnSecondary, inputCls } from "../../lib/ui";
import type { Product } from "../../types/product";

const schema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "At least 2 characters")
    .max(40, "At most 40 characters")
    .regex(/^[A-Z0-9_-]+$/, "Letters, digits, - and _ only"),
  name: z.string().trim().min(2, "At least 2 characters").max(120, "At most 120 characters"),
  description: z.string().trim().max(1000, "At most 1000 characters"),
  price: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter an amount like 499 or 499.50"),
  initialStock: z.string().trim().regex(/^\d+$/, "Whole number, 0 or more"),
  reorderLevel: z.string().trim().regex(/^\d+$/, "Whole number, 0 or more"),
});
type FormValues = z.infer<typeof schema>;

function ProductForm({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const qc = useQueryClient();
  const isEdit = product !== null;
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      sku: product?.sku ?? "",
      name: product?.name ?? "",
      description: product?.description ?? "",
      price: product ? paiseToRupees(product.pricePaise) : "",
      initialStock: product ? String(product.stock) : "0",
      reorderLevel: product ? String(product.reorderLevel) : "0",
    },
  });

  const mutation = useMutation({
    mutationFn: (v: FormValues) => {
      const pricePaise = rupeesToPaise(v.price) ?? 0;
      if (product) {
        return updateProduct(product.id, {
          name: v.name,
          description: v.description,
          pricePaise,
          reorderLevel: Number(v.reorderLevel),
        });
      }
      return createProduct({
        sku: v.sku,
        name: v.name,
        description: v.description || undefined,
        pricePaise,
        initialStock: Number(v.initialStock),
        reorderLevel: Number(v.reorderLevel),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      toast.success(isEdit ? "Product updated" : "Product created");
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
      {serverError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          {serverError}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field label="SKU" htmlFor="sku" error={errors.sku?.message} hint={isEdit ? "SKU can't be changed" : undefined}>
          <input id="sku" className={inputCls} readOnly={isEdit} placeholder="KB-001" {...register("sku")} />
        </Field>
        <Field label="Price (₹)" htmlFor="price" error={errors.price?.message}>
          <input id="price" inputMode="decimal" className={inputCls} placeholder="499.00" {...register("price")} />
        </Field>
      </div>

      <Field label="Name" htmlFor="name" error={errors.name?.message}>
        <input id="name" className={inputCls} {...register("name")} />
      </Field>

      <Field label="Description" htmlFor="description" error={errors.description?.message}>
        <textarea id="description" rows={3} className={inputCls} {...register("description")} />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        {!isEdit && (
          <Field label="Initial stock" htmlFor="initialStock" error={errors.initialStock?.message}>
            <input id="initialStock" inputMode="numeric" className={inputCls} {...register("initialStock")} />
          </Field>
        )}
        <Field
          label="Reorder level"
          htmlFor="reorderLevel"
          error={errors.reorderLevel?.message}
          hint="Flagged as low stock at or below this"
        >
          <input id="reorderLevel" inputMode="numeric" className={inputCls} {...register("reorderLevel")} />
        </Field>
      </div>

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={mutation.isPending} className={btnPrimary}>
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          {isEdit ? "Save changes" : "Create product"}
        </button>
      </div>
    </form>
  );
}

interface Props {
  open: boolean;
  product: Product | null;
  onClose: () => void;
}

export default function ProductFormModal({ open, product, onClose }: Props) {
  return (
    <Modal open={open} title={product ? "Edit product" : "New product"} onClose={onClose}>
      <ProductForm product={product} onClose={onClose} />
    </Modal>
  );
}