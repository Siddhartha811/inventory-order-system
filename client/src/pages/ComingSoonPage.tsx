export default function ComingSoonPage({
  title,
  description = "This page is coming in a later milestone.",
}: {
  title: string;
  description?: string;
}) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-600">
        {description}
      </div>
    </div>
  );
}