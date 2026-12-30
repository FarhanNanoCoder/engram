export function ThinkingIndicator({ label }: { label: string }) {
  return (
    <div className="animate-in fade-in text-muted-foreground flex items-center gap-2 text-sm" role="status">
      <span className="flex gap-1" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="bg-primary size-1.5 animate-bounce rounded-full" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
      {label}
    </div>
  );
}
