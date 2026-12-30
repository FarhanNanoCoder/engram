from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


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
