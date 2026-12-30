# Backend module contracts

Internal interfaces between backend packages. Import paths and signatures here are binding.

## Conventions

- Python 3.12, async everywhere (SQLAlchemy 2.0 async + asyncpg, httpx, qdrant-client `AsyncQdrantClient`).
- Repositories `flush()` only. Services own the transaction and call `session.commit()`. Routes never commit.
- Errors raised from services use `app.core.exceptions`; routes do not catch them, a global handler maps them.
- Logging: `from app.core.logging import get_logger; log = get_logger(__name__)`; log with `log.info("event_name", extra={...})`.

## app.core

```python
# config.py
class Settings(BaseSettings):            # env vars upper-case, reads backend/.env
    app_env: str = "dev"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:3000"]
    database_url: str                     # postgresql+asyncpg://...
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: SecretStr | None = None
    qdrant_collection: str = "engineering_knowledge"
    openai_api_key: SecretStr = SecretStr("")
    openai_base_url: str | None = None
    llm_model: str = "gpt-4o-mini"
    llm_temperature: float = 0.1
    llm_timeout_seconds: float = 60
    llm_max_retries: int = 2
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536
    embedding_batch_size: int = 64
    chunk_size_tokens: int = 800
    chunk_overlap_tokens: int = 120
    retrieval_top_k: int = 5
    retrieval_score_threshold: float = 0.3
    context_token_budget: int = 6000
    agent_max_iterations: int = 5
    memory_window_messages: int = 10
    upload_dir: str = "/data/uploads"
    max_upload_mb: int = 20
    allowed_extensions: list[str] = [".pdf", ".md", ".markdown", ".txt", ".py", ".js", ".ts", ".tsx", ".jsx", ".go", ".java", ".rs", ".rb", ".php", ".cs", ".cpp", ".c", ".h", ".kt", ".swift", ".scala", ".sql", ".yaml", ".yml", ".json", ".toml"]
    worker_poll_interval_seconds: float = 2.0
    job_max_retries: int = 3
    job_stale_after_seconds: int = 600
    github_token: SecretStr | None = None
    github_max_files: int = 500
    github_max_file_kb: int = 200

settings = Settings()

# exceptions.py
class AppError(Exception):   status_code = 400;  def __init__(self, message: str): ...
class NotFoundError(AppError):      status_code = 404
class ConflictError(AppError):      status_code = 409
class ValidationError(AppError):    status_code = 422
class PayloadTooLargeError(AppError): status_code = 413
class UpstreamError(AppError):      status_code = 502   # LLM / embedding / GitHub failures
def register_exception_handlers(app: FastAPI) -> None

# logging.py
def configure_logging() -> None    # JSON formatter on stdout
def get_logger(name: str) -> logging.Logger

# observability.py   (owned by AI agent)
@contextmanager
def timer() -> Iterator[Timer]      # Timer.ms: float, set on exit
```

## app.db

```python
# session.py
engine: AsyncEngine
SessionLocal: async_sessionmaker[AsyncSession]
async def get_session() -> AsyncIterator[AsyncSession]     # FastAPI dependency

# models/  (Base in models/base.py; one file per aggregate; models/__init__.py re-exports all)
Document, IngestionJob, DocumentChunk, Conversation, Message, ToolExecution
# enums.py: SourceType, DocumentStatus, JobStatus, JobStage   (str, Enum)
# JSONB attribute names: Document.meta, Message.meta, ToolExecution.input
# Document.jobs relationship (order_by created_at), Document.chunks relationship

# repositories/  — each class takes `session: AsyncSession` in __init__
class DocumentRepository:
    async def create(self, **fields) -> Document
    async def get(self, document_id: UUID) -> Document | None
    async def get_by_hash(self, content_hash: str) -> Document | None
    async def list(self, source_type: str | None = None, status: str | None = None) -> list[Document]   # newest first
    async def update(self, document: Document, **fields) -> Document
    async def delete(self, document: Document) -> None

class IngestionJobRepository:
    async def create(self, document_id: UUID, max_retries: int) -> IngestionJob   # status QUEUED
    async def get(self, job_id: UUID) -> IngestionJob | None
    async def list(self, status: str | None = None, limit: int = 100) -> list[IngestionJob]  # newest first
    async def latest_for_document(self, document_id: UUID) -> IngestionJob | None
    async def claim_next(self) -> IngestionJob | None       # QUEUED oldest, FOR UPDATE SKIP LOCKED, sets RUNNING + started_at
    async def update(self, job: IngestionJob, **fields) -> IngestionJob
    async def requeue_stale(self, older_than_seconds: int) -> int   # RUNNING & updated_at older → QUEUED

class ChunkRepository:
    async def replace_for_document(self, document_id: UUID, chunks: list[dict]) -> None   # dict keys = DocumentChunk columns
    async def list_for_document(self, document_id: UUID) -> list[DocumentChunk]
    async def delete_for_document(self, document_id: UUID) -> None

class ConversationRepository:
    async def create(self, title: str | None = None, user_id: str | None = None) -> Conversation
    async def get(self, conversation_id: UUID) -> Conversation | None
    async def list(self, user_id: str | None = None) -> list[Conversation]   # updated_at desc
    async def touch(self, conversation: Conversation, title: str | None = None) -> None   # bumps updated_at
    async def delete(self, conversation: Conversation) -> None

class MessageRepository:
    async def add(self, conversation_id: UUID, role: str, content: str, meta: dict | None = None) -> Message
    async def list_for_conversation(self, conversation_id: UUID, limit: int | None = None) -> list[Message]  # chronological; limit = last N

class ToolExecutionRepository:
    async def add(self, conversation_id: UUID, tool_name: str, input: dict, status: str,
                  duration_ms: int, output_summary: str | None = None, error: str | None = None,
                  message_id: UUID | None = None) -> ToolExecution
    async def list_for_conversation(self, conversation_id: UUID) -> list[ToolExecution]
```

## app.schemas

Platform agent owns `documents.py`, `ingestion.py`, `conversations.py`, `health.py`.
AI agent owns `search.py`, `chat.py`. Field lists are in [architecture.md §8](architecture.md#schemas). All use `model_config = ConfigDict(from_attributes=True)` where they map ORM rows.

## Services consumed by routes (AI agent implements, platform agent calls)

```python
# app/ingestion/service.py
class IngestionService:
    async def ingest_upload(self, session, filename: str, content: bytes) -> tuple[Document, IngestionJob | None, bool]   # bool = duplicate
    async def register_github(self, session, url: str, branch: str | None) -> tuple[Document, IngestionJob | None, bool]
    async def reindex(self, session, document_id: UUID) -> IngestionJob
    async def retry_job(self, session, job_id: UUID) -> IngestionJob          # ConflictError unless FAILED
    async def delete_document(self, session, document_id: UUID) -> None       # Qdrant points + file + rows
def get_ingestion_service() -> IngestionService                               # cached singleton

# app/retrieval/service.py
class SearchFilters(BaseModel): document_id: UUID|None; repository_id: UUID|None; source_type: str|None; chunk_type: str|None
class RetrievalService:
    async def search(self, query: str, top_k: int | None = None, score_threshold: float | None = None,
                     filters: SearchFilters | None = None) -> list[SearchResult]
    async def health(self) -> bool
def get_retrieval_service() -> RetrievalService

# app/agents/orchestrator.py
class ChatOrchestrator:
    async def chat(self, session, request: ChatRequest, user_id: str | None = None) -> ChatResponse
def get_chat_orchestrator() -> ChatOrchestrator
```

Routes return ORM rows through response models; `DocumentOut.latest_job` is filled by the route via `IngestionJobRepository.latest_for_document`.

## Worker

`python -m app.workers.ingestion_worker` — loop: `requeue_stale` → `claim_next` → `IngestionPipeline.run(job_id)` → sleep `worker_poll_interval_seconds` when idle. Graceful shutdown on SIGTERM. Qdrant collection is ensured on startup of both API (lifespan) and worker via `VectorStore.ensure_collection()`.
