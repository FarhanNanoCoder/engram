from pathlib import Path
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ProviderId = Literal["ollama", "openrouter"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_ignore_empty=True,
        extra="ignore",
        # a validation error must never echo a secret
        hide_input_in_errors=True,
    )

    app_env: str = "dev"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:3000"]
    database_url: str
    secret_key: SecretStr
    allowed_hosts: list[str] = ["localhost", "127.0.0.1", "backend", "host.docker.internal"]
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: SecretStr | None = None
    qdrant_collection: str = "engineering_knowledge"
    llm_provider: ProviderId = "ollama"
    ollama_base_url: str = "http://host.docker.internal:11434"
    ollama_chat_model: str = "qwen3:30b-a3b"
    ollama_think: bool = False
    ollama_context_length: int = 32768
    # set by make dev: the container cannot see the host's RAM; 0 = unknown
    host_memory_gb: float = 0
    openrouter_api_key: SecretStr = SecretStr("")
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_chat_model: str = "qwen/qwen3-30b-a3b"
    llm_temperature: float = 0.1
    llm_timeout_seconds: float = 180
    llm_max_retries: int = 2
    embedding_provider: Literal["ollama", "openai"] = "ollama"
    embedding_base_url: str = "http://host.docker.internal:11434/v1"
    embedding_api_key: SecretStr = SecretStr("ollama")
    embedding_model: str = "qwen3-embedding:0.6b"
    embedding_dimensions: int = 1024
    embedding_batch_size: int = 64
    embedding_num_ctx: int = 2048
    ollama_keep_alive: str = "2m"
    title_model: str = "qwen3:0.6b"
    chunk_size_tokens: int = 800
    chunk_overlap_tokens: int = 120
    retrieval_top_k: int = 5
    retrieval_score_threshold: float = 0.3
    context_token_budget: int = 6000
    # used when the model's context window is unknown
    context_default_tokens: int = 32768
    completion_reserve_tokens: int = 2048
    agent_max_iterations: int = 5
    # where the browser reaches this API; OAuth servers redirect back to it
    public_api_url: str = "http://localhost:8000"
    mcp_timeout_seconds: float = 30
    mcp_max_result_chars: int = 8000
    # hard cap on the verbatim tail; its real size is history_tail_ratio of the input budget
    memory_window_messages: int = 40
    history_tail_ratio: float = 0.3
    # background model that writes the thread memory; the Settings page overrides it
    memory_provider: ProviderId = "ollama"
    memory_model: str = "qwen3:1.7b"
    # smallest context for a local memory model; grows when the thread memory needs more
    memory_num_ctx: int = 8192
    memory_rebuild_every: int = 5
    conversation_index_collection: str = "conversation_messages"
    recall_top_k: int = 4
    recall_score_threshold: float = 0.4
    recall_min_chars: int = 20
    artifact_max_bytes: int = 500_000
    upload_dir: str = "/data/uploads"
    max_upload_mb: int = 20
    max_extracted_chars: int = 5_000_000
    max_chunks_per_document: int = 5000
    allowed_extensions: list[str] = [
        ".pdf", ".md", ".markdown", ".txt", ".py", ".js", ".ts", ".tsx", ".jsx", ".go",
        ".java", ".rs", ".rb", ".php", ".cs", ".cpp", ".c", ".h", ".kt", ".swift",
        ".scala", ".sql", ".yaml", ".yml", ".json", ".toml",
    ]  # fmt: skip
    worker_poll_interval_seconds: float = 2.0
    job_max_retries: int = 3
    job_stale_after_seconds: int = 600
    github_token: SecretStr | None = None
    github_max_files: int = 500
    github_max_file_kb: int = 200

    @property
    def weak_secret_key(self) -> bool:
        key = self.secret_key.get_secret_value()
        return len(key) < 32 or "<" in key or key == "change-me"

    @model_validator(mode="after")
    def _require_strong_secret_in_prod(self):
        if self.app_env.lower() in {"prod", "production"} and self.weak_secret_key:
            raise ValueError("SECRET_KEY must be a random value of at least 32 characters")
        return self


settings = Settings()
