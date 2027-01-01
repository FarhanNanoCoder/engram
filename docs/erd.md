# Entity relationship diagram

Every Postgres table Engram uses, generated from the SQLAlchemy models in `backend/app/db/models/` (migrations `0001`–`0008`). Solid lines are real foreign keys; dotted lines are links kept by the code without a foreign key (ids stored in a column or in Qdrant payloads).

## Chats, memory and artifacts

```mermaid
erDiagram
    conversations ||--o{ messages : "has (cascade)"
    conversations ||--o{ tool_executions : "logs (cascade)"
    conversations ||--o| conversation_memory : "summarised in (cascade)"
    conversations ||--o{ artifacts : "owns (cascade)"
    messages |o--o{ tool_executions : "produced by (set null)"
    messages |o--o{ artifacts : "created in (set null)"
    messages |o--o{ artifact_versions : "written in (set null)"
    artifacts ||--|{ artifact_versions : "versions (cascade)"
    conversation_memory }o..o| messages : "covers_until_message_id"
    messages ||..o{ QDRANT_conversation_messages : "indexed as (vector only)"

    conversations {
        uuid id PK
        string user_id "nullable"
        string title "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    messages {
        uuid id PK
        uuid conversation_id FK
        string role "user | assistant"
        text content
        jsonb meta "sources, trace, metadata, artifacts, stopped"
        timestamptz created_at
    }
    tool_executions {
        uuid id PK
        uuid conversation_id FK
        uuid message_id FK "nullable"
        string tool_name
        jsonb input
        text output_summary "nullable"
        string status
        text error "nullable"
        int duration_ms
        timestamptz created_at
    }
    conversation_memory {
        uuid conversation_id PK, FK
        text summary
        jsonb facts "text + source_message_id"
        jsonb decisions
        jsonb open_items
        uuid covers_until_message_id "nullable, no FK"
        int version
        string model
        bool edited_by_user
        timestamptz updated_at
    }
    artifacts {
        uuid id PK
        uuid conversation_id FK
        uuid message_id FK "nullable"
        string title
        string type "html | svg | mermaid | markdown | code"
        string language "nullable"
        int current_version
        int size_bytes
        timestamptz created_at
        timestamptz updated_at
    }
    artifact_versions {
        uuid artifact_id PK, FK
        int version PK
        text content
        uuid message_id FK "nullable"
        timestamptz created_at
    }
    QDRANT_conversation_messages {
        uuid point_id "message id (chunked: up to 8)"
        uuid conversation_id "payload"
        uuid message_id "payload"
        string role "payload"
        int chunk "payload, no text stored"
    }
```

## Knowledge: documents and ingestion

```mermaid
erDiagram
    documents ||--o{ document_chunks : "split into (cascade)"
    documents ||--o{ ingestion_jobs : "processed by (cascade)"
    document_chunks ||..|| QDRANT_engineering_knowledge : "embedded as"

    documents {
        uuid id PK
        string name
        string source_type "pdf | markdown | text | code | github"
        string source_ref
        string file_path "nullable"
        string content_hash
        string status "PENDING | PROCESSING | COMPLETED | FAILED"
        int chunk_count
        jsonb meta
        text error_message "nullable"
        timestamptz ingested_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    document_chunks {
        uuid id PK
        uuid document_id FK
        int sequence
        string content_hash
        string file_path "nullable"
        int start_line "nullable"
        int end_line "nullable"
        string chunk_type
    }
    ingestion_jobs {
        uuid id PK
        uuid document_id FK
        string status "QUEUED | RUNNING | COMPLETED | FAILED"
        string stage "validating .. finalizing, nullable"
        int retry_count
        int max_retries
        text error_message "nullable"
        timestamptz started_at "nullable"
        timestamptz finished_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    QDRANT_engineering_knowledge {
        uuid point_id "= document_chunks.id"
        uuid document_id "payload"
        text content "payload"
        string file_path "payload"
        int start_line "payload"
        string embedding_model "payload"
    }
```

## Settings, models and MCP

```mermaid
erDiagram
    mcp_servers ||--o{ mcp_oauth_entries : "tokens and client (cascade)"

    mcp_servers {
        uuid id PK
        string name
        string url
        string transport "streamable_http | sse"
        text headers_encrypted "nullable, Fernet"
        bool enabled
        jsonb disabled_tools
        jsonb tools
        string status "unknown | connected | error | needs_auth"
        text last_error "nullable"
        timestamptz last_checked_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    mcp_oauth_entries {
        string key PK
        uuid server_id FK "nullable"
        string kind "MCP SDK storage kind, e.g. tokens"
        text value_encrypted "Fernet"
        timestamptz expires_at "nullable"
    }
    provider_credentials {
        string provider PK "openrouter"
        text api_key_encrypted "Fernet"
        timestamptz created_at
        timestamptz updated_at
    }
    custom_models {
        uuid id PK
        string provider "ollama | openrouter"
        string model_id
        string display_name "nullable"
        int context_length "nullable"
        bool supports_tools
        bool supports_reasoning
        bool free
        string status "ready | pulling | error"
        int pull_progress "nullable"
        text pull_error "nullable"
        bigint size_bytes "nullable"
        text parameters "nullable"
        text quantization "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    app_settings {
        string key PK "e.g. background_models"
        jsonb value
    }
```

## What deleting removes

| Delete | Also removed |
|---|---|
| a conversation | its messages, tool executions, memory row, artifacts and their versions (DB cascade), plus its Qdrant `conversation_messages` points (code, best effort) |
| a message (retry replaces content in place) | nothing; tool executions, artifacts and versions keep the row with `message_id` set to null |
| an artifact | its versions |
| a document | its chunks and ingestion jobs (DB cascade), plus its Qdrant points (code) |
| an MCP server | its OAuth entries; pending sign-ins without a server expire on their own |
