import { Brain, Check, CodeXml, LoaderCircle, Search, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import type { ChatState, TraceItem } from '../engine/reducer.ts';

const appear = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 } };

function Inline({ text }: { text: string }) {
  return text.split(/(\[\d+\]|`[^`]+`)/).map((part, i) => {
    if (/^\[\d+\]$/.test(part))
      return (
        <span key={i} className="bg-primary/15 text-link mx-0.5 rounded px-1 text-[11px] font-bold">
          {part.slice(1, -1)}
        </span>
      );
    if (part.startsWith('`'))
      return (
        <code key={i} className="bg-muted rounded border px-1 font-mono text-[11px]">
          {part.slice(1, -1)}
        </code>
      );
    return part;
  });
}

function Trace({ item }: { item: TraceItem }) {
  if (item.type === 'thinking')
    return (
      <motion.div {...appear} className="border-l-2 pl-2">
        <p className="text-muted-foreground flex items-center gap-1 text-[11px] font-bold">
          <Brain className="size-3" /> Thinking
        </p>
        <p className="text-muted-foreground text-xs whitespace-pre-wrap">{item.text}</p>
      </motion.div>
    );
  const Status = !item.done ? LoaderCircle : item.done.failed ? X : Check;
  return (
    <motion.div {...appear} className="bg-muted/50 flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px]">
      <Status className={`size-3.5 ${item.done ? (item.done.failed ? 'text-destructive' : 'text-success') : 'text-link animate-spin'}`} />
      <Search className="size-3" />
      <b className="font-mono">{item.name}</b>
      {item.badge && <span className="bg-info/20 text-info rounded px-1 font-bold">{item.badge}</span>}
      <span className="text-muted-foreground truncate">"{item.input}"</span>
      {item.done && (
        <span className="text-muted-foreground ml-auto">
          {item.done.label} · {item.done.ms} ms
        </span>
      )}
    </motion.div>
  );
}

const Bubble = ({ text }: { text: string }) => (
  <p className="bg-primary text-primary-foreground ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md px-3 py-1.5 text-sm">{text}</p>
);

export function ChatPreview({ chat }: { chat: ChatState }) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    // while history is being dropped, that is the thing to look at
    const dropped = !chat.answer && box.querySelector<HTMLElement>('[data-dropped]');
    box.scrollTo({ top: dropped ? dropped.offsetTop - box.offsetTop - 8 : box.scrollHeight });
  }, [chat]);

  return (
    <div className="bg-card flex h-full flex-col overflow-hidden rounded-2xl border">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-1.5">
        <motion.h3 key={chat.title} {...appear} className="truncate text-sm font-bold">
          {chat.title ?? 'New chat'}
        </motion.h3>
        <span className="text-muted-foreground shrink-0 text-[11px]">What you see in Engram</span>
      </div>
      <div className="flex min-h-0 flex-1">
      <div ref={scroller} className="min-h-0 min-w-0 flex-1 space-y-2 overflow-y-auto p-3">
        {!chat.user && !chat.history.length && <p className="text-muted-foreground pt-6 text-center text-sm">Ask anything about your codebase.</p>}
        {chat.history.map((m, i) => (
          <div
            key={i}
            data-dropped={m.state === 'dropped' || undefined}
            className={`rounded-lg px-2 py-0.5 text-[11px] ${m.role === 'user' ? 'ml-12 text-right' : 'mr-12'} ${m.state === 'dropped' ? 'bg-destructive/10 line-through opacity-70' : m.state === 'not_sent' ? 'border border-dashed text-center opacity-60' : 'bg-muted'}`}
          >
            {m.text}
            {m.state === 'dropped' && <b className="text-destructive ml-1 inline-block no-underline">dropped</b>}
          </div>
        ))}
        {chat.user && <Bubble text={chat.user} />}
        {chat.trace.map((item, i) => (
          <Trace key={i} item={item} />
        ))}
        {chat.status && !chat.answer && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <LoaderCircle className="size-3 animate-spin" /> {chat.status}
          </p>
        )}
        {chat.answer && (
          <motion.p key={chat.answer.length} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="text-sm leading-6 break-words whitespace-pre-wrap">
            <Inline text={chat.answer} />
          </motion.p>
        )}
        {chat.cards.map((card) => (
          <motion.div key={card.title + card.sub} {...appear} className="flex items-center gap-2 rounded-xl border px-3 py-2">
            <CodeXml className="text-link size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <b className="block truncate text-sm">{card.title}</b>
              <span className="text-muted-foreground block text-[11px]">{card.sub}</span>
            </span>
            <span className="text-link text-[11px] font-bold">Open</span>
          </motion.div>
        ))}
        {chat.sources.length > 0 && (
          <motion.ul {...appear} className="flex flex-wrap gap-1">
            {chat.sources.map((s) => (
              <li key={s.n} className="rounded-full border px-2 py-0.5 font-mono text-[10.5px]" title={`score ${s.score}`}>
                <b className="text-link">{s.n}</b> {s.location}
              </li>
            ))}
          </motion.ul>
        )}
        {chat.meta && <p className="text-muted-foreground text-[11px]">{chat.meta}</p>}
      </div>
      {chat.panel && (
        <motion.aside {...appear} aria-label="Artifact panel" className="w-2/5 shrink-0 overflow-y-auto border-l p-2">
          <p className="truncate text-xs font-bold">
            {chat.panel.title} · v{chat.panel.version}
          </p>
          <p className="text-muted-foreground mb-2 text-[10px]">sandboxed iframe</p>
          {chat.panel.lines.map((line) => (
            <p key={line} className="mb-1 rounded-lg border bg-white px-2 py-1.5 text-xs font-bold text-slate-900">
              {line}
            </p>
          ))}
        </motion.aside>
      )}
      </div>
    </div>
  );
}
