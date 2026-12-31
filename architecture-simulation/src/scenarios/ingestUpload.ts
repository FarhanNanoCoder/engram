import type { Mutation, Scenario, Step, Values } from '../engine/types.ts';
import { EMBED_MODEL } from './common.ts';
import upload from './data/upload.json' with { type: 'json' };

export const DOC = 'd41c…';
export const JOB = 'j07a…';
const NAME = 'payments-runbook.txt';
const point = (i: number) => upload.chunks[i];
const pointId = (i: number) => `uuid5(${DOC}:${i}:${point(i).hash})`;

export const payload = (i: number): Values => ({
  chunk_id: pointId(i),
  document_id: DOC,
  repository_id: null,
  document_name: NAME,
  source_type: 'text',
  content_kind: 'text',
  file_path: NAME,
  chunk_type: 'text',
  content: `${point(i).head}…`,
  start_line: point(i).start,
  end_line: point(i).end,
  sequence: i,
  content_hash: `${point(i).hash}…`,
  embedding_model: EMBED_MODEL,
});

export const job = (values: Values): Mutation => ({ op: 'update', table: 'ingestion_jobs', id: JOB, values });
export const doc = (values: Values): Mutation => ({ op: 'update', table: 'documents', id: DOC, values });

export const queue: Step[] = [
  {
    id: 'upload',
    phase: 'API',
    title: 'Upload a file',
    active: ['browser', 'api'],
    packet: { from: 'browser', to: 'api', label: 'POST /documents' },
    explain: 'The filename is cleaned, the extension must be allowed, and the file at most 20 MB and not empty. A sha256 of the bytes finds duplicates: the same file under another name is not indexed twice.',
    payload: [{ title: 'POST /api/v1/documents (multipart)', body: `file: ${NAME}  (${upload.tokens} tokens of text)\ncontent_hash = sha256(file bytes)` }],
    chat: [{ k: 'doc', patch: { name: NAME, status: 'PENDING', note: 'Uploading' } }],
  },
  {
    id: 'register',
    phase: 'API',
    title: 'Write down the work, reply 202',
    active: ['api', 'postgres', 'browser'],
    packet: { from: 'api', to: 'postgres', label: 'document + job' },
    explain: 'The upload request only saves the file and records the work. A documents row (PENDING) and an ingestion_jobs row (QUEUED) are committed, and the API replies 202. The slow part happens elsewhere.',
    payload: [{ title: '202 Accepted', body: { document: { id: DOC, name: NAME, status: 'PENDING' }, job: { id: JOB, status: 'QUEUED' }, duplicate: false } }],
    db: [
      { op: 'insert', table: 'documents', id: DOC, values: { id: DOC, name: NAME, source_type: 'text', source_ref: NAME, file_path: `/data/uploads/${DOC}/${NAME}`, content_hash: '9be2…', status: 'PENDING', chunk_count: 0, error_message: null, ingested_at: null } },
      { op: 'insert', table: 'ingestion_jobs', id: JOB, values: { id: JOB, document_id: DOC, status: 'QUEUED', stage: null, retry_count: 0, max_retries: 3, error_message: null, started_at: null, finished_at: null } },
    ],
    chat: [{ k: 'doc', patch: { note: 'Queued' } }],
  },
  {
    id: 'claim',
    phase: 'Worker',
    title: 'The worker claims the job',
    active: ['worker', 'postgres'],
    packet: { from: 'worker', to: 'postgres', label: 'SKIP LOCKED' },
    explain: 'The queue is just a table. The worker takes the oldest QUEUED job with FOR UPDATE SKIP LOCKED, so two workers never get the same one. With nothing to do it sleeps 2 s. Jobs stuck RUNNING for 600 s are re-queued first.',
    payload: [{ title: 'SQL', body: `SELECT * FROM ingestion_jobs\nWHERE status = 'QUEUED'\nORDER BY created_at\nLIMIT 1\nFOR UPDATE SKIP LOCKED;\n\nUPDATE ingestion_jobs SET status = 'RUNNING', started_at = now();` }],
    db: [job({ status: 'RUNNING', started_at: '11:02:00' }), doc({ status: 'PROCESSING' })],
    chat: [{ k: 'doc', patch: { status: 'PROCESSING', note: 'Claimed by the worker' } }],
  },
];

export const parse: Step[] = [
  {
    id: 'extract',
    phase: 'Worker',
    title: 'Extract the text',
    active: ['worker', 'postgres'],
    packet: { from: 'worker', to: 'postgres', label: 'stage: extracting' },
    explain: 'Parsing turns bytes into text: pypdf for PDF, front matter blanked (not removed) for Markdown, UTF-8 for the rest. More than 5,000,000 characters fails the job.',
    payload: [{ title: 'Extracted text (start)', body: upload.text.split('\n').slice(0, 8).join('\n') }],
    db: [job({ stage: 'extracting' })],
    chat: [{ k: 'doc', patch: { stage: 'extracting', note: 'Reading the file' } }],
  },
  {
    id: 'chunk',
    phase: 'Worker',
    title: 'Cut into chunks with overlap',
    active: ['worker', 'postgres'],
    packet: { from: 'worker', to: 'postgres', label: 'stage: chunking' },
    explain: `A whole file is too big and too vague to search. Each chunk is at most 800 tokens, with up to 120 repeated between neighbours. These are the real splitter boundaries for this ${upload.tokens}-token file: see the line map below. More than 5000 chunks fails the job.`,
    payload: [{ title: 'Chunks', body: upload.chunks.map((c) => `chunk ${c.sequence}  lines ${c.start}-${c.end}  ${c.tokens} tokens`).join('\n') + '\n\n' + upload.overlaps.map((o, i) => `overlap ${i}/${i + 1}: lines ${o.lines?.join('-')} (${o.tokens} tokens)`).join('\n') }],
    db: [job({ stage: 'chunking' })],
    chat: [{ k: 'doc', patch: { stage: 'chunking', cut: 3, note: '3 chunks' } }],
  },
];

export const embedStep: Step = {
  id: 'embed',
  phase: 'Worker',
  title: 'Embed one batch',
  active: ['worker', 'embedder', 'postgres'],
  packet: { from: 'worker', to: 'embedder', label: 'up to 64 texts' },
  explain: 'Chunks go to Ollama in batches of 64 (here there are just 3, so one batch). Each text comes back as 1024 numbers. A vector of another length is rejected. num_ctx 2048 keeps memory low.',
  payload: [{ title: 'POST /api/embed', body: { model: EMBED_MODEL, input: ['<chunk 0 text>', '<chunk 1 text>', '<chunk 2 text>'], truncate: true, keep_alive: '2m', options: { num_ctx: 2048 } } }],
  db: [job({ stage: 'embedding' })],
  chat: [{ k: 'doc', patch: { stage: 'embedding', note: 'Embedding batch 1 of 1' } }],
};

export const finish: Step[] = [
  {
    id: 'upsert',
    phase: 'Worker',
    title: 'Upsert the batch into Qdrant',
    active: ['worker', 'qdrant'],
    packet: { from: 'worker', to: 'qdrant', label: '3 points' },
    explain: 'Each chunk becomes one point: an id (from document, sequence and content hash), the vector, and a payload. The chunk text lives here, not in Postgres. Vectors never pile up in memory.',
    payload: [{ title: 'Point payload (chunk 0)', body: payload(0) }],
    db: upload.chunks.map((_, i) => ({ op: 'insert' as const, table: 'qdrant points' as const, id: `p${i}`, values: { id: pointId(i), vector: '[1024 floats]', ...payload(i) } })),
    chat: [{ k: 'doc', patch: { embedded: 3, note: 'Stored in Qdrant' } }],
  },
  {
    id: 'index',
    phase: 'Worker',
    title: 'Remove older points',
    active: ['worker', 'qdrant', 'postgres'],
    packet: { from: 'worker', to: 'qdrant', label: 'delete old' },
    explain: 'Only after every batch is stored are older points of this document removed (on a re-index). A failed run therefore never leaves a document empty. If you deleted the document meanwhile, its new vectors are dropped.',
    payload: [{ title: 'Qdrant delete', body: `must     document_id = "${DOC}"\nmust_not id in [the 3 new ids]` }],
    db: [job({ stage: 'indexing' })],
    chat: [{ k: 'doc', patch: { stage: 'indexing' } }],
  },
  {
    id: 'finalize',
    phase: 'Worker',
    title: 'Record it in Postgres: done',
    active: ['worker', 'postgres', 'browser'],
    packet: { from: 'worker', to: 'postgres', label: 'COMPLETED' },
    explain: 'document_chunks gets one row per chunk (same id as the Qdrant point, only where it sits), the document becomes COMPLETED and so does the job. It can now be searched and cited.',
    db: [
      job({ stage: 'finalizing' }),
      ...upload.chunks.map((c, i) => ({ op: 'insert' as const, table: 'document_chunks' as const, id: `c${i}`, values: { id: pointId(i), document_id: DOC, sequence: i, content_hash: `${c.hash}…`, file_path: NAME, start_line: c.start, end_line: c.end, chunk_type: 'text' } })),
      doc({ status: 'COMPLETED', chunk_count: 3, ingested_at: '11:02:06', error_message: null }),
      job({ status: 'COMPLETED', finished_at: '11:02:06' }),
    ],
    chat: [{ k: 'doc', patch: { status: 'COMPLETED', stage: 'finalizing', chunkCount: 3, note: '3 chunks indexed' } }],
  },
];

export const ingestUpload: Scenario = {
  id: 'ingest-upload',
  group: 'Ingestion',
  title: 'Upload a document',
  tab: 'Database',
  blurb: 'Queue, chunk, embed, store',
  variantOf: 'ingest-upload',
  variantLabel: 'Success',
  steps: [...queue, ...parse, embedStep, ...finish],
};

export const ingestFailure: Scenario = {
  ...ingestUpload,
  id: 'ingest-failure',
  variantLabel: 'Fail and retry',
  steps: [
    ...queue,
    ...parse,
    embedStep,
    {
      id: 'fail',
      phase: 'Failure',
      title: 'Ollama is down: the job fails',
      active: ['worker', 'embedder', 'postgres'],
      packet: { from: 'worker', to: 'postgres', label: 'FAILED' },
      explain: 'Any error marks the job and the document FAILED with the message (first 1000 characters) and counts an attempt. Because this document was never indexed successfully, any partial vectors are removed.',
      db: [
        job({ status: 'FAILED', retry_count: 1, error_message: 'Embedding request failed: ConnectError', finished_at: '11:02:03' }),
        doc({ status: 'FAILED', error_message: 'Embedding request failed: ConnectError' }),
      ],
      chat: [{ k: 'doc', patch: { status: 'FAILED', error: 'Embedding request failed: ConnectError', note: 'Attempt 1 of 3' } }],
    },
    {
      id: 'retry',
      phase: 'Retry',
      title: 'Click retry: back to QUEUED',
      active: ['browser', 'api', 'postgres'],
      packet: { from: 'browser', to: 'api', label: 'retry job' },
      explain: 'Only FAILED jobs with retry_count below max_retries (3, JOB_MAX_RETRIES) can be retried. The same job row is queued again.',
      payload: [{ title: 'Request', body: `POST /api/v1/ingestion/${JOB}/retry` }],
      db: [job({ status: 'QUEUED', stage: null, error_message: null, started_at: null, finished_at: null }), doc({ status: 'PENDING', error_message: null })],
      chat: [{ k: 'doc', patch: { status: 'PENDING', stage: null, error: null, note: 'Queued again' } }],
    },
    { ...queue[2], id: 'claim-again', title: 'The worker claims it again' },
    { ...embedStep, id: 'embed-again', title: 'Parse, chunk, embed again', explain: 'Ollama is back. The job starts from the beginning; the chunk ids are the same as they would have been, because they come from the content.' },
    ...finish,
  ],
};
