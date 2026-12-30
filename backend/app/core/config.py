from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ProviderId = Literal["ollama", "openrouter"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_ignore_empty=True,
        extra="ignore",
    )

    app_env: str = "dev"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:3000"]
    database_url: str
    secret_key: SecretStr
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: SecretStr | None = None
    qdrant_collection: str = "engineering_knowledge"
    llm_provider: ProviderId = "ollama"
    ollama_base_url: str = "http://host.docker.internal:11434"
    ollama_chat_model: str = "qwen3:30b-a3b"
    ollama_think: bool = False
    ollama_context_length: int = 32768
    openrouter_api_key: SecretStr = SecretStr("")
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_chat_model: str = "qwen/qwen3-30b-a3b"
    llm_temperature: float = 0.1
    llm_timeout_seconds: float = 180
    llm_max_retries: int = 2
    embedding_base_url: str = "http://host.docker.internal:11434/v1"
    embedding_api_key: SecretStr = SecretStr("ollama")
    embedding_model: str = "qwen3-embedding:0.6b"
    embedding_dimensions: int = 1024
    embedding_batch_size: int = 64
    chunk_size_tokens: int = 800
    chunk_overlap_tokens: int = 120
    retrieval_top_k: int = 5
    retrieval_score_threshold: float = 0.3
    context_token_budget: int = 6000
    agent_max_iterations: int = 5
    mcp_timeout_seconds: float = 30
    mcp_max_result_chars: int = 8000
    memory_window_messages: int = 10
    upload_dir: str = "/data/uploads"
    max_upload_mb: int = 20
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


settings = Settings()
