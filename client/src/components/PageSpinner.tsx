import { Loader2 } from "lucide-react";

export default function PageSpinner() {
  return (
    <div className="grid h-64 place-items-center">
      <Loader2 className="size-6 animate-spin text-indigo-600" aria-label="Loading page" />
    </div>
  );
}