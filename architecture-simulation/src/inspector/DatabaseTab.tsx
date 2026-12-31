import type { Row, SimState } from '../engine/reducer.ts';

const text = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

const STYLE = {
  insert: 'border-success bg-success/10',
  update: 'border-warning bg-warning/10',
  delete: 'border-destructive bg-destructive/10 line-through',
};

function RowCard({ row }: { row: Row }) {
  return (
    <div className={`rounded-lg border p-2 ${row.change ? STYLE[row.change] : ''}`}>
      {row.change && <span className="float-right text-[10px] font-extrabold uppercase">{row.change}</span>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 font-mono text-[11px] leading-5">
        {Object.entries(row.values).map(([key, value]) => {
          const changed = row.changed.includes(key);
          return (
            <div key={key} className={`contents ${changed ? 'font-bold' : ''}`}>
              <dt className="text-muted-foreground">{key}</dt>
              <dd className={`truncate ${changed ? 'bg-warning/30 rounded px-1' : ''}`} title={text(value)}>
                {text(value)}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function DatabaseTab({ tables }: { tables: SimState['tables'] }) {
  const entries = Object.entries(tables);
  if (!entries.length) return <p className="text-muted-foreground text-sm">No rows yet.</p>;
  // tables touched by this step first
  const touched = (rows: Row[]) => rows.some((r) => r.change);
  entries.sort(([, a], [, b]) => Number(touched(b)) - Number(touched(a)));
  return (
    <div className="space-y-4">
      {entries.map(([table, rows]) => (
        <section key={table}>
          <h3 className="mb-1.5 flex items-baseline gap-2 font-mono text-xs font-bold">
            {table}
            <span className="text-muted-foreground font-sans font-normal">
              {table.startsWith('qdrant') ? 'Qdrant' : 'Postgres'} · {rows.length} shown
            </span>
          </h3>
          <div className="space-y-1.5">
            {[...rows]
              .sort((a, b) => Number(!!b.change) - Number(!!a.change))
              .map((row) => (
                <RowCard key={row.id} row={row} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
