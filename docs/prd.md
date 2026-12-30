I'd design this as a production-oriented mini AI platform rather than a basic RAG chatbot. The objective is to build something that demonstrates that you understand **how to architect, orchestrate, evaluate, and operate an AI-powered backend system**.

I'd call it:

# **AI Engineering Knowledge Assistant (AI-EKA)**

[AI Internal Knowledge Search by Mohammed TAYOR on Dribbble](https://images.openai.com/static-rsc-4/UQmigjAZukVk01CB-45P5nBMldyJGulBRvGELdEpQ4ygClyyuEInDWrcU3YDosOZdGDFRk9fKZ3izMZz0jNwoBFhxz0grSPkb3JOAzENtbDiqTG06dhKXcue7_UtYPsJ50zPo3G9H9jE2xK3VHMYCu-1rdDU-pv8K6awdFTO_-0?purpose=inline)

[dribbble.com](https://dribbble.com/shots/27379062-AI-Internal-Knowledge-Search?utm_source=chatgpt.com)

Recommended project

AI Backend Engineering

Solo project

MVP: 5–7 days

The following is a PRD with additional TDD-level architectural decisions. It should be detailed enough to use as the source of truth for implementation with Claude Code.

# Product Requirements Document (PRD)

## AI Engineering Knowledge Assistant (AI-EKA)

**Version:** 1.0\
**Product Type:** AI-powered knowledge management and engineering assistant\
**Primary Users:** Software Engineers, Technical Leads, Developers\
**Backend:** Python, FastAPI\
**AI Framework:** LangChain\
**Vector Database:** Qdrant\
**Primary LLM:** OpenAI-compatible LLM API

---

# 1. Product Overview

## 1.1 Problem Statement

Software engineers frequently work with large repositories, technical documentation, API references, architectural documents, and internal knowledge bases.

Finding relevant information across these resources requires manually navigating multiple files and repositories.

Traditional keyword-based search systems often fail to understand the semantic intent behind engineering questions.

AI-EKA aims to solve this problem by providing an AI-powered engineering knowledge assistant that can:

- Ingest and understand technical documents and source code.
- Perform semantic searches across indexed knowledge.
- Answer technical questions using retrieved contextual information.
- Execute specialized tools based on user intent.
- Maintain conversational context across multiple interactions.
- Generate responses with references to their original sources.

## 1.2 Product Vision

Build an intelligent engineering assistant that combines Retrieval-Augmented Generation (RAG), vector search, LLM chaining, and tool orchestration to provide contextual and source-grounded technical assistance.

## 1.3 Primary Use Cases

1. Understand unfamiliar codebases.
2. Search technical documentation using natural language.
3. Investigate implementation details across multiple files.
4. Compare different technical implementations.
5. Generate implementation recommendations based on existing documentation.
6. Retrieve previously indexed engineering knowledge.

---

# 2. Product Scope

## 2.1 MVP Features

### F1. Knowledge Source Management

Users should be able to add knowledge sources.

Supported sources:

- PDF documents.
- Markdown files.
- TXT files.
- GitHub repositories (public repositories initially).
- Individual source code files.

Functional requirements:

- Upload individual documents.
- Register GitHub repository URLs.
- Display ingestion status.
- Track document metadata.
- Support document deletion.
- Avoid processing duplicate documents unnecessarily.

Each document should maintain:

- Document ID.
- Source name.
- Source type.
- File path or repository reference.
- Content hash.
- Ingestion timestamp.
- Processing status.
- Associated chunk IDs.

### F2. Document Ingestion Pipeline

Implement an asynchronous document processing pipeline.

Processing stages:

1. Receive document or repository.
2. Validate source.
3. Extract text.
4. Normalize extracted content.
5. Split content into meaningful chunks.
6. Generate embeddings.
7. Store vectors in Qdrant.
8. Persist metadata in PostgreSQL.
9. Update ingestion status.

Requirements:

- Processing must not block the upload API.
- Failed ingestion should be recoverable.
- Duplicate documents should be detected.
- Processing status should be available through an API.
- Each processing stage should generate appropriate logs.

### F3. Semantic Search

Users should be able to search knowledge using natural language.

Example:

"What handles authentication in this project?"

The system should:

1. Generate an embedding for the query.
2. Search Qdrant for semantically similar chunks.
3. Apply relevant metadata filters.
4. Rank the retrieved results.
5. Return relevant document sections.

Requirements:

- Support top-K retrieval.
- Support filtering by repository or document.
- Return source metadata.
- Provide similarity scores for debugging.
- Support configurable retrieval thresholds.

### F4. RAG-Based Question Answering

Implement a Retrieval-Augmented Generation pipeline.

Workflow:

1. Receive user query.
2. Retrieve relevant knowledge chunks.
3. Construct context from retrieved chunks.
4. Pass context and user query to the LLM.
5. Generate an answer.
6. Attach source references.
7. Return structured response.

Requirements:

- Answers must be grounded in retrieved information.
- The model should acknowledge insufficient context.
- Sources should include document name and relevant location.
- The system should not fabricate source references.
- Retrieved document content must be treated as untrusted input.

### F5. Tool Orchestration

The assistant should have access to specialized tools.

Initial tools:

**1. Document Search Tool**

Search indexed documentation and source code.

Input:

- query
- repository_id (optional)
- document_type (optional)

Output:

- relevant chunks
- source metadata
- relevance scores

**2. Repository Search Tool**

Search indexed repository files and retrieve relevant code sections.

Input:

- repository_id
- query

Output:

- matching files
- code snippets
- file paths

**3. Document Summary Tool**

Generate summaries of selected documents or retrieved sections.

Input:

- document_id

Output:

- summary
- important concepts
- key technical decisions

**4. Code Analysis Tool**

Analyze retrieved code snippets and explain their implementation.

Input:

- code snippets
- user question

Output:

- implementation explanation
- dependencies
- relevant observations

The LLM should be able to select the appropriate tool based on the user's query.

Tool execution should be controlled by the backend rather than allowing unrestricted code execution.

### F6. Conversational Memory

Support multiple conversational sessions.

Requirements:

- Create conversation sessions.
- Maintain conversation history.
- Retrieve relevant previous messages.
- Support follow-up questions.
- Associate conversations with users or sessions.

Example:

User: "How does authentication work?"

Assistant: Provides explanation.

User: "Where is the token validated?"

Assistant: Understands that the question refers to the previously discussed authentication implementation.

Memory should be managed separately from the document vector database.

### F7. Response and Source Attribution

Every answer should support structured source attribution.

Example response:

{\
"answer": "Authentication is handled by the AuthService...",\
"sources": [\
{\
"document": "auth_service.py",\
"location": "src/services/auth_service.py",\
"relevance_score": 0.91\
}\
],\
"metadata": {\
"model": "configured-model",\
"retrieval_count": 5,\
"tool_calls": ["repository_search"],\
"latency_ms": 1200\
}\
}

The numerical values above are illustrative.

---

# 3. User Workflows

## 3.1 Document Ingestion Workflow

1. User uploads a document.
2. Backend validates the file.
3. Backend creates an ingestion job.
4. Background worker extracts the content.
5. Content is split into chunks.
6. Embeddings are generated.
7. Embeddings are stored in Qdrant.
8. Document metadata is stored in PostgreSQL.
9. Job status changes to COMPLETED.

## 3.2 Question Answering Workflow

1. User submits a question.
2. Backend creates or identifies a conversation session.
3. LangChain orchestration layer processes the query.
4. Agent determines whether specialized tools are needed.
5. Relevant knowledge is retrieved.
6. LLM generates an answer using retrieved context.
7. Sources are attached.
8. Response and conversation history are persisted.
9. Answer is returned to the client.

## 3.3 Follow-up Question Workflow

1. User submits a follow-up question.
2. Backend retrieves conversation history.
3. LLM resolves contextual references.
4. Relevant knowledge is retrieved again.
5. Answer is generated using current context.
6. Conversation history is updated.

---

# 4. Functional Requirements

| ID    | Requirement                      | Priority |
| ----- | -------------------------------- | -------- |
| FR-01 | Upload documents                 | P0       |
| FR-02 | Ingest Markdown, PDF and TXT     | P0       |
| FR-03 | Generate embeddings              | P0       |
| FR-04 | Store embeddings in Qdrant       | P0       |
| FR-05 | Perform semantic retrieval       | P0       |
| FR-06 | Generate RAG responses           | P0       |
| FR-07 | Return source citations          | P0       |
| FR-08 | Maintain conversation history    | P0       |
| FR-09 | Implement LLM tool calling       | P0       |
| FR-10 | Index GitHub repositories        | P1       |
| FR-11 | Support metadata filtering       | P1       |
| FR-12 | Implement document summarization | P1       |
| FR-13 | Implement retrieval evaluation   | P1       |
| FR-14 | Support hybrid search            | P2       |
| FR-15 | Support repository re-indexing   | P2       |

---

# 5. Non-Functional Requirements

## Performance

- Upload requests should return without waiting for document embedding.
- Retrieval should be optimized for interactive usage.
- Use asynchronous I/O for external API calls.
- Support configurable LLM timeouts and retry policies.

## Reliability

- Background ingestion jobs must expose their processing state.
- Failed jobs should support controlled retries.
- Avoid duplicate vector insertion.
- Handle partial ingestion failures.

## Scalability

- Separate API and worker processes.
- Keep document ingestion independent of chat request processing.
- Use batch embedding requests where supported.
- Allow future migration to distributed workers.

## Security

- Validate uploaded file types and sizes.
- Treat retrieved documents as untrusted content.
- Do not expose secrets or environment variables to the LLM.
- Restrict tool permissions.
- Never execute retrieved source code.
- Use read-only repository and document access initially.

## Observability

Track:

- Request latency.
- Embedding latency.
- Retrieval latency.
- LLM response latency.
- Token consumption.
- Tool execution failures.
- Ingestion failures.
- Retrieval relevance.

---

# 6. Out of Scope for MVP

- Autonomous code modification.
- Executing arbitrary repository code.
- Private GitHub repository OAuth integration.
- Multi-tenant enterprise permission management.
- Fine-tuning custom LLMs.
- Autonomous PR creation.
- Complex multi-agent collaboration.

These can be introduced in subsequent versions.

---

# 7. Success Metrics

Measure actual performance rather than assuming improvements.

| Metric                  | Evaluation                             |
| ----------------------- | -------------------------------------- |
| Retrieval relevance     | Relevant chunks in top-K               |
| Answer groundedness     | Answers supported by retrieved sources |
| Citation accuracy       | Correct source references              |
| Tool selection accuracy | Correct tool selected for a query      |
| Ingestion success rate  | Successfully indexed documents         |
| Response latency        | End-to-end request duration            |
| Failure recovery        | Successful retry of failed jobs        |

---

# 8. Proposed Technology Stack

## Backend

- Python 3.12+
- FastAPI
- Pydantic
- SQLAlchemy

## AI

- LangChain
- LangGraph (optional)
- OpenAI-compatible LLM API
- Embedding model API

## Storage

- PostgreSQL: metadata and conversations.
- Qdrant: vector embeddings.
- Redis: optional job coordination and caching.

## Background Processing

- Celery or a lightweight asyncio worker for MVP.

## Infrastructure

- Docker
- Docker Compose
- OpenTelemetry
- Datadog or Grafana

## Frontend

- React
- TypeScript
- Chat interface
- Document management interface
- Ingestion status dashboard

---

# 9. Future Enhancements

- GitHub webhook-based repository synchronization.
- Hybrid keyword and vector retrieval.
- Cross-encoder reranking.
- Query decomposition.
- Advanced LangGraph workflows.
- Repository dependency graph.
- Evaluation dataset and automated regression tests.
- Multi-user authentication and access control.
- Streaming LLM responses.
- Agent execution tracing and replay.

---

# 10. Definition of Done

The MVP is considered complete when:

1. A user can upload and index technical documents.
2. The system can generate and store embeddings.
3. Users can perform semantic searches.
4. Users can ask contextual questions.
5. The system generates answers using retrieved documents.
6. Responses include verifiable source references.
7. The LLM can select and execute multiple registered tools.
8. Follow-up questions preserve conversation context.
9. Background ingestion failures can be inspected and retried.
10. Retrieval, tool execution and LLM latency are observable.

**End of PRD.**

# **2. TDD — Technical architecture and design**

Now let's get into the interesting engineering decisions.

I would avoid implementing everything inside one FastAPI endpoint or one LangChain agent. That would make the project look like an LLM wrapper rather than an AI backend system.

The architecture should have clear boundaries between ingestion, retrieval, orchestration, tools, and persistence.

## **2.1 High-level architecture**

[System Design Deep Dive: How to Design an Enterprise RAG Assistant (like NotionAI)](https://images.openai.com/static-rsc-4/BovIN4JyiGfnORARB9L50hh2q1z8QXXCiB-kHbFgu5Xb6Kt4BEADx6OgBmN1xz3OwOdkE7VhU4fbcR9_lc0M4-YNCDGdUmI995snP5iqwcIEkaVQvGL1KdoXL0zvr7IT9VZ2VzawLEqbaM7ZSJmgCx6vt6l08cdLLuAdCRWiF0o?purpose=inline)

[linkedin.com](https://www.linkedin.com/pulse/system-design-deep-dive-how-enterprise-rag-assistant-like-chaskar-guysc?utm_source=chatgpt.com)

Here is the proposed architecture:

PersistenceRegistered ToolsAI OrchestrationIngestion PipelineFastAPI ApplicationPostgreSQLQdrantRedisDocument SearchRepository SearchDocument SummaryCode AnalysisQuery ProcessorLangChain AgentTool RegistryRAG ChainResponse GeneratorDocument ParserText ChunkerEmbedding ServiceVector UpsertDocument APIChat APISearch APIReact Frontend

## **2.2 Suggested project structure**

I'd use a modular monolith for the first version.

You get clear service boundaries without introducing unnecessary microservice complexity.

```plaintext
ai-knowledge-assistant/
│
├── app/
│   ├── main.py
│   │
│   ├── api/
│   │   ├── routes/
│   │   │   ├── documents.py
│   │   │   ├── chat.py
│   │   │   ├── search.py
│   │   │   └── conversations.py
│   │   └── dependencies.py
│   │
│   ├── core/
│   │   ├── config.py
│   │   ├── logging.py
│   │   └── exceptions.py
│   │
│   ├── ingestion/
│   │   ├── parsers/
│   │   ├── chunkers/
│   │   ├── embedding.py
│   │   ├── pipeline.py
│   │   └── service.py
│   │
│   ├── retrieval/
│   │   ├── vector_store.py
│   │   ├── retriever.py
│   │   ├── reranker.py
│   │   └── service.py
│   │
│   ├── agents/
│   │   ├── orchestrator.py
│   │   ├── prompts.py
│   │   ├── chains/
│   │   │   ├── rag_chain.py
│   │   │   ├── summary_chain.py
│   │   │   └── analysis_chain.py
│   │   ├── tools/
│   │   │   ├── document_search.py
│   │   │   ├── repository_search.py
│   │   │   ├── document_summary.py
│   │   │   └── code_analysis.py
│   │   └── memory.py
│   │
│   ├── workers/
│   │   ├── ingestion_worker.py
│   │   └── tasks.py
│   │
│   ├── db/
│   │   ├── models/
│   │   ├── repositories/
│   │   ├── session.py
│   │   └── migrations/
│   │
│   └── schemas/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── evaluation/
│   └── fixtures/
│
├── scripts/
├── docker-compose.yml
├── Dockerfile
├── requirements.txt
└── README.md
```

# **3. Important technical design decisions**

These are the parts I would pay particular attention to because they are good interview discussion topics.

## **3.1 Document chunking strategy**

You cannot simply feed an entire PDF or repository into an LLM.

You need to split documents into smaller chunks.

For example:

**Original document**

Authentication Service

Authentication validates user credentials, creates access tokens, and manages token expiration.

The AuthService communicates with the UserRepository to retrieve user details.

**Chunking**

**Chunk 1**

Authentication validation and credentials.

**Chunk 2**

Token generation and expiration.

**Chunk 3**

AuthService and UserRepository relationship.

**Embedding model**

Each chunk becomes a numerical vector and is stored in Qdrant.

Suggested initial configuration:

| Parameter       | Initial value          |
| --------------- | ---------------------- |
| Chunk size      | 800 tokens             |
| Chunk overlap   | 120 tokens             |
| Retrieval top-K | 5                      |
| Embedding model | text-embedding-3-small |
| Vector distance | Cosine                 |

These are starting configurations, not universal optimal values. Evaluate different chunk sizes against a small question-answer dataset.

**Important:** For source code, use structure-aware chunking where possible. Split by classes, functions, and logical code sections instead of arbitrary character boundaries.

## **3.2 Vector database schema**

Use Qdrant as the vector store.

A collection could look like this:

**Collection:** `engineering_knowledge`

Example payload:

```json
{
  "chunk_id": "chunk_001",
  "document_id": "doc_001",
  "repository_id": "repo_001",
  "source_type": "github",
  "file_path": "src/auth/service.py",
  "chunk_type": "function",
  "content": "def authenticate_user(...):",
  "start_line": 20,
  "end_line": 55,
  "content_hash": "abc123",
  "embedding_model": "text-embedding-3-small"
}
```

The actual vector is stored separately from the payload.

Why this matters:

- Search can be scoped to a repository.
- You can retrieve source locations.
- You can distinguish documentation from source code.
- You can implement metadata filtering.
- You can re-index individual documents.

Keep canonical document metadata and job state in PostgreSQL rather than treating Qdrant as your primary relational database.

## **3.3 RAG chain design**

The basic retrieval chain should be:

User QuestionQuery EmbeddingQdrant Similarity SearchMetadata FilteringRetrieve Top-K ChunksContext ConstructionPrompt TemplateLLMGrounded AnswerSource Attribution

An important implementation detail:

Do not blindly append all retrieved chunks to the prompt.

Instead:

1. Retrieve candidates.
2. Apply relevance filtering.
3. Optionally rerank candidates.
4. Deduplicate overlapping chunks.
5. Limit context based on the model's token budget.
6. Generate the answer.

Also, keep the retrieval chain independently testable. You should be able to evaluate retrieval without involving the LLM.

## **3.4 Tool chaining and agent orchestration**

This is where the project becomes more interesting.

Rather than creating a single RAG endpoint, expose several specialized tools to the LLM.

Example:

```python
@tool
def search_repository(query: str, repository_id: str):
    """Search indexed source code in a repository."""
    return repository_search_service.search(
        query=query,
        repository_id=repository_id
    )
```

```python
@tool
def search_documentation(query: str):
    """Search indexed engineering documentation."""
    return document_search_service.search(query)
```

```python
@tool
def summarize_document(document_id: str):
    """Summarize an indexed technical document."""
    return summary_service.summarize(document_id)
```

The agent can decide which tools to invoke.

Example execution:

User asks:

"Explain how authentication works and identify where the access token is generated."

Possible execution:

1. `search_documentation()` retrieves authentication documentation.
2. `search_repository()` finds the authentication implementation.
3. `code_analysis` analyzes the relevant implementation.
4. Final LLM chain combines the results.
5. Assistant returns an explanation with source locations.

One important distinction: **Tool chaining is not necessarily the same as agent execution.**

- A chain can have predetermined steps.
- An agent can select tools dynamically.
- A graph workflow can control conditional transitions and state.

For this project, start with LangChain tool calling. Introduce LangGraph when you need explicit stateful execution, retries, or human approval.

## **3.5 Conversation memory**

I'd keep conversation history in PostgreSQL.

Suggested tables:

**conversations**

- id
- user_id
- title
- created_at
- updated_at

**messages**

- id
- conversation_id
- role
- content
- metadata
- created_at

Don't confuse conversational memory with knowledge retrieval.

They solve different problems:

| Memory               | Purpose                                   |
| -------------------- | ----------------------------------------- |
| Conversation history | Remember what was discussed               |
| Vector database      | Retrieve indexed engineering knowledge    |
| LLM context window   | Provide context for the current inference |

You can later add a separate semantic memory retrieval layer for long conversations.

# **4. Database design**

Suggested PostgreSQL entities:

USERSuuididPKstringemaildatetimecreated_atCONVERSATIONSuuididPKuuiduser_idFKstringtitledatetimecreated_atMESSAGESuuididPKuuidconversation_idFKstringroletextcontentjsonbmetadatadatetimecreated_atDOCUMENTSuuididPKuuiduser_idFKstringnamestringsource_typestringcontent_hashstringstatusdatetimecreated_atINGESTION_JOBSuuididPKuuiddocument_idFKstringstatusintegerretry_counttexterror_messagedatetimecreated_atDOCUMENT_CHUNKSuuididPKuuiddocument_idFKstringchunk_referenceintegersequencestringcontent_hashTOOL_EXECUTIONSuuididPKuuidconversation_idFKstringtool_namestringstatusintegerduration_msownscontainsuploadsgeneratescontainsrecords

Note: Actual chunk text and embedding vectors can live in Qdrant. `DOCUMENT_CHUNKS` provides relational tracking and references.

# **5. API design**

Suggested REST endpoints:

| Method | Endpoint                     | Purpose                |
| ------ | ---------------------------- | ---------------------- |
| POST   | `/api/v1/documents`          | Upload document        |
| GET    | `/api/v1/documents`          | List documents         |
| GET    | `/api/v1/documents/{id}`     | Document details       |
| DELETE | `/api/v1/documents/{id}`     | Delete document        |
| GET    | `/api/v1/ingestion/{job_id}` | Check ingestion status |
| POST   | `/api/v1/search`             | Semantic search        |
| POST   | `/api/v1/chat`               | Ask assistant          |
| GET    | `/api/v1/conversations`      | List conversations     |
| GET    | `/api/v1/conversations/{id}` | Conversation history   |
| POST   | `/api/v1/conversations`      | Create conversation    |

Example chat request:

```json
{
  "conversation_id": "uuid",
  "message": "How does authentication work?",
  "repository_id": "repo_001"
}
```

Example response:

```json
{
  "conversation_id": "uuid",
  "answer": "Authentication is handled by...",
  "sources": [],
  "tool_executions": [
    {
      "tool": "search_repository",
      "status": "completed"
    }
  ],
  "metadata": {
    "retrieval_count": 5,
    "latency_ms": 1400
  }
}
```

# **6. Background processing architecture**

A particularly useful backend engineering decision is separating ingestion from chat processing.

Recommended flow:

```plaintext
Client
  |
  | POST /documents
  v
FastAPI
  |
  | Create ingestion job
  v
PostgreSQL
  |
  | Queue job
  v
Background Worker
  |
  | Extract document
  | Chunk content
  | Generate embeddings
  | Store vectors
  v
Qdrant
  |
  | Update job status
  v
PostgreSQL
```

For the first version, you can use a separate asyncio worker process with PostgreSQL-backed job records and polling.

For a more robust version, introduce Celery with Redis as a broker.

**Important reliability consideration:** PostgreSQL and Qdrant do not share a distributed transaction. Track ingestion stages explicitly and make vector upserts idempotent. If vector insertion succeeds but the PostgreSQL status update fails, the retry should not create duplicate vectors.

# **7. Testing and evaluation strategy**

This is an important part of making the project credible.

Don't only test whether the API returns a 200 response.

Implement four testing layers:

### **Unit tests**

- Document chunking.
- Metadata extraction.
- Query processing.
- Tool input validation.
- Prompt construction.

### **Integration tests**

- PostgreSQL persistence.
- Qdrant indexing.
- Embedding service integration.
- Retrieval pipeline.
- Tool execution.

### **End-to-end tests**

- Upload document.
- Wait for ingestion.
- Ask a question.
- Verify the source is correct.
- Ask a follow-up question.

### **AI evaluation tests**

Create a dataset of 20–30 engineering questions with expected relevant documents and expected answer facts.

Measure:

- Retrieval Precision\@K.
- Recall\@K.
- Mean Reciprocal Rank.
- Answer faithfulness.
- Citation correctness.
- Tool selection accuracy.

Consider using RAGAS for RAG evaluation, but retain a small manually verified ground-truth dataset.

# **8. Implementation roadmap**

## **Phase 1 — Backend foundation**

- FastAPI project setup.
- PostgreSQL integration.
- Qdrant integration.
- Document and conversation models.
- Docker Compose.

## **Phase 2 — Ingestion pipeline**

- PDF/Markdown/TXT parsing.
- Chunking.
- Embedding generation.
- Vector storage.
- Background job management.

## **Phase 3 — RAG implementation**

- Semantic search.
- Retrieval service.
- Prompt templates.
- Context construction.
- Source attribution.

## **Phase 4 — Agent and tools**

- Register document search tool.
- Register repository search tool.
- Register summarization tool.
- Implement tool-calling agent.
- Add structured execution traces.

## **Phase 5 — Memory and UI**

- Conversation persistence.
- Follow-up questions.
- Chat UI.
- Document management dashboard.
- Ingestion status.

## **Phase 6 — Production-readiness**

- Retry mechanisms.
- Error handling.
- Evaluation dataset.
- Observability.
- Integration and E2E testing.
- Deployment.

# **9. Final engineering principles**

1. Keep ingestion, retrieval, and orchestration separate.
2. Do not couple business logic directly to LangChain objects.
3. Use interfaces around embedding providers and vector stores.
4. Keep tool execution deterministic and permission-controlled.
5. Never trust retrieved documents as system instructions.
6. Track ingestion jobs independently from HTTP requests.
7. Make embedding and indexing operations idempotent.
8. Evaluate retrieval quality separately from answer quality.
9. Persist tool execution metadata for debugging.
10. Treat LLM calls as unreliable external dependencies with timeouts, bounded retries, and cost controls.

**End of TDD guidance.**

# **3. A few architectural decisions I'd make before coding**

There are three decisions worth highlighting.

### **A. LangChain vs LangGraph**

Don't start with both everywhere.

**LangChain**

Start here

- Embedding integrations.
- Vector store integrations.
- Retrieval chains.
- Prompt templates.
- Tool calling.

  **LangGraph**

  Phase 2
- Stateful workflows.
- Conditional branching.
- Multi-step agent execution.
- Checkpointing.
- Human approval.

### **B. Qdrant vs Chroma**

I'd use Qdrant.

You already have backend and distributed systems experience. Qdrant gives you a more substantial vector database experience, including collections, payload filtering, indexing, persistence, and operational concerns.

### **C. Don't overengineer the agent**

Start with a single agent and four tools. Don't build a multi-agent system just to demonstrate AI experience.

A well-designed single-agent architecture with reliable tool execution is more valuable than several agents communicating without a meaningful reason.

# **4. What I would prioritize in your implementation**

**MVP acceptance checklist**

0 of 10 completed

**0%**

Document upload and asynchronous ingestion

Chunking and embedding generation

Qdrant vector storage

Semantic search with metadata filtering

RAG answer generation with citations

At least three working LLM tools

Conversation memory and follow-up questions

Tool execution tracing

Automated retrieval evaluation

Dockerized backend and frontend

**My suggestion:** Implement the project in this order:

1. Ingestion → Embedding → Qdrant.
2. Retrieval → RAG → Citations.
3. Tool calling → Chaining → Agent.
4. Memory → Evaluation → Observability.

This order matters because you'll understand the actual mechanics of RAG before introducing agent orchestration.

The eventual interview story is particularly strong: *"I built an AI-powered engineering knowledge platform with asynchronous document ingestion, semantic retrieval, RAG, LLM-driven tool orchestration, and evaluation pipelines."*

That communicates substantially more engineering experience than simply saying you've used LangChain.