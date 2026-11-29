export function AuthHeading({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className="mb-8">
      <h1 className="font-display text-2xl sm:text-3xl">{title}</h1>
      {lead ? <p className="mt-3 text-muted">{lead}</p> : null}
    </div>
  );
}
