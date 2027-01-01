# Architecture simulation

A scripted, visual replay of [how Engram works](../docs/pipeline.md): new chat, resumed chat, thread memory update, thinking and
non-thinking models, a misbehaving model, retry, document and GitHub ingestion, an MCP tool call, and artifacts.
No model, API or database is needed.

```
make sim                                # from the repo root
make -C architecture-simulation help    # install, dev (:5174), build, preview, lint, typecheck, test
```

Space plays and pauses, the arrow keys step. Links keep the position: `#resume/9` is step 9 of the resume
scenario. `?theme=light` or `?theme=dark` picks the theme.

Scenarios are data in `src/scenarios/*.ts`, replayed by `src/engine/reducer.ts`. Settings, event, table and
column names are copied from the backend, so update a scenario when the pipeline changes. Scores, timings,
ids and some token counts are examples. The chunk boundaries in `src/scenarios/data/upload.json` come from
running the backend's chunker on that text.
