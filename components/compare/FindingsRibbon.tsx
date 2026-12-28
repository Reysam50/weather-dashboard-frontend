export default function FindingsRibbon({ items }: { items: string[] }) {
  return (
    <section className="bg-card-bg rounded-2xl border border-border-line p-5 space-y-2">
      <h2 className="font-semibold text-white">What the data shows</h2>
      <ul className="list-disc pl-5 space-y-1 text-sm text-on-surface-variant">
        {items.map((text) => <li key={text}>{text}</li>)}
      </ul>
    </section>
  );
}
