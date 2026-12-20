import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import Modal from "../../components/Modal";
import Field from "../../components/Field";
import { cancelOrder, updateOrderStatus } from "../../api/orders";
import { getErrorMessage } from "../../lib/error";
import { ACTION_LABEL, type Advance } from "../../lib/orderFlow";
import { btnDanger, btnPrimary, btnSecondary, inputCls } from "../../lib/ui";
import type { Order } from "../../types/order";

export type OrderAction = { kind: "advance"; to: Advance } | { kind: "cancel" };

const DESCRIPTION: Record<Advance, string> = {
  confirmed: "The order will be marked as confirmed.",
  shipped: "The order will be marked as shipped.",
  delivered: "This is final. A delivered order can't be changed afterwards.",
};

function ActionForm({ order, action, onClose }: { order: Order; action: OrderAction; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const isCancel = action.kind === "cancel";

  const mutation = useMutation({
    mutationFn: (reason: string) =>
      action.kind === "cancel"
        ? cancelOrder(order.id, reason)
        : updateOrderStatus(order.id, action.to, reason || undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["stock-movements"] });
      toast.success(isCancel ? `Order ${order.orderNumber} cancelled` : `Order ${order.orderNumber} updated`);
      onClose();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  const submit = () => {
    const reason = note.trim();
    if ((isCancel || reason) && reason.length < 3) {
      setError(isCancel ? "A reason is required (at least 3 characters)" : "At least 3 characters");
      return;
    }
    if (reason.length > 300) {
      setError("At most 300 characters");
      return;
    }
    setError(null);
    mutation.mutate(reason);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        {action.kind === "cancel"
          ? "Cancelling restores the stock for every item in this order. This can't be undone."
          : DESCRIPTION[action.to]}
      </p>

      <Field label={isCancel ? "Reason" : "Note (optional)"} htmlFor="note" error={error ?? undefined}>
        <textarea
          id="note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={inputCls}
          placeholder={isCancel ? "e.g. Customer changed their mind" : "e.g. Handed to courier"}
        />
      </Field>

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnSecondary}>
          {isCancel ? "Keep order" : "Cancel"}
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={mutation.isPending}
          className={isCancel ? btnDanger : btnPrimary}
        >
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          {action.kind === "cancel" ? "Cancel order" : ACTION_LABEL[action.to]}
        </button>
      </div>
    </div>
  );
}

export default function OrderActionModal({
  order,
  action,
  onClose,
}: {
  order: Order;
  action: OrderAction | null;
  onClose: () => void;
}) {
  const title = !action ? "" : action.kind === "cancel" ? "Cancel this order?" : `${ACTION_LABEL[action.to]}?`;
  return (
    <Modal open={action !== null} title={title} onClose={onClose}>
      {action && <ActionForm order={order} action={action} onClose={onClose} />}
    </Modal>
  );
}