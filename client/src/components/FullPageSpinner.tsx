import { Loader2 } from "lucide-react";

export default function FullPageSpinner() {
  return (
    <div className="grid min-h-screen place-items-center">
      <Loader2 className="size-6 animate-spin text-indigo-600" aria-label="Loading" />
    </div>
  );
}