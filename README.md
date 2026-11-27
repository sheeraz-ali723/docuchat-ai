# DocuChat AI

DocuChat AI is a document question-answering application for PDF files. Upload
a document, ask questions in a per-document chat, and review the passages used
to ground each answer. The application combines a Next.js frontend, a FastAPI
backend, PostgreSQL with pgvector, and Google's Gemini API.

## Features

- Account signup and login with JWT bearer authentication and Argon2 password
  hashing.
- Upload, list, and delete PDF documents (up to 10 MB per file).
- Extract PDF text, split it into overlapping chunks, and store vector
  embeddings for semantic retrieval.
- Ask questions in a document-specific chat and receive answers with source
  passages and similarity scores.
- Reopen documents with their previous chat history.
- Store uploaded files locally in a persistent Docker volume or in Amazon S3.
- Responsive dashboard and chat interface with loading and error states.
- Docker Compose development stack, pytest backend suite, and GitHub Actions
  build-and-deploy workflow for AWS EC2.

## Architecture

```mermaid
flowchart LR
    Browser["Browser<br/>Next.js + React"]
    API["FastAPI<br/>REST + JWT"]
    PDF["PDF extraction<br/>chunking"]
    Gemini["Gemini API<br/>embeddings + answers"]
    DB[("PostgreSQL<br/>pgvector")]
    Storage["Local volume<br/>or Amazon S3"]

    Browser -->|"JSON / multipart<br/>Bearer token"| API
    API --> PDF
    PDF -->|"text and chunks"| Gemini
    Gemini -->|"vectors and grounded answers"| API
    API -->|"users, documents,<br/>chunks, chat history"| DB
    API -->|"uploaded PDF"| Storage
    DB -->|"nearest chunk search"| API
```

The API extracts selectable text from uploaded PDFs, creates overlapping text
chunks, requests embeddings, and stores the chunks and vectors in PostgreSQL.
For each question, it retrieves up to four relevant passages and asks Gemini
to generate a grounded answer. The answer and its source passages are saved
with the document's chat history.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Backend | Python 3.12, FastAPI, Pydantic, SQLAlchemy 2 |
| Database | PostgreSQL 16, pgvector |
| AI and document processing | Google Gemini API, pypdf, tiktoken |
| File storage | Persistent local volume or Amazon S3 |
| Containers and deployment | Docker, Docker Compose, GitHub Actions, GHCR, AWS EC2 |
| Tests | pytest |

## Quick start

### Requirements

- Docker Engine with Docker Compose (or Docker Desktop).
- A Gemini API key for PDF indexing and AI chat.
- Git, to clone the project.

### Run with Docker Compose

1. Copy the example environment file and edit it:

   ```powershell
   Copy-Item .env.example .env
   ```

   Set strong, unique values for `POSTGRES_PASSWORD` and `JWT_SECRET_KEY`.
   Set `GEMINI_API_KEY` to enable document indexing and chat. The defaults are
   intended for local development only.

2. Build and start the services from the project root:

   ```sh
   docker compose up --build
   ```

3. Open the application and API references:

   - Frontend: <http://localhost:3000>
   - Interactive API documentation: <http://localhost:8000/docs>
   - API health: <http://localhost:8000/health>

The API initializes the database schema when it starts. Compose keeps
PostgreSQL data and locally stored uploads in named volumes.

To stop the services, run `docker compose down`. To also delete the database
and uploaded files, run `docker compose down -v` (**this permanently deletes
the volumes' data**).

### Run backend tests

From the project root, change into the backend directory:

```sh
cd backend
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

The tests cover PDF extraction and chunking, password verification, access
tokens, and chat request validation. The test configuration uses a
test-only JWT secret; do not use it as a production secret.

## Configuration

The root `.env.example` lists supported variables. Common settings:

| Variable | Purpose |
| --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | PostgreSQL database credentials |
| `JWT_SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES` | Signed API access tokens |
| `GEMINI_API_KEY` | Enables document embeddings and AI-generated answers |
| `GEMINI_EMBEDDING_MODEL`, `GEMINI_CHAT_MODEL` | Gemini models used for indexing and chat |
| `NEXT_PUBLIC_API_URL` | API URL embedded in the frontend at build time |
| `FRONTEND_ORIGIN` | Allowed browser origin for API CORS |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET` | Optional S3 storage configuration |

Local file storage is used when S3 is not configured. PDFs must contain
selectable text; OCR for scanned documents is not currently included. See
[DEPLOYMENT.md](DEPLOYMENT.md) for the EC2 deployment guide and GitHub Actions
configuration.

## Screenshots

Screenshots are not included yet. Add captures of the dashboard, document
upload flow, and document chat here when available.

## API documentation

The API exposes interactive Swagger UI at `/docs` and ReDoc at `/redoc` when
the backend is running. See [API.md](API.md) for a concise endpoint and
payload summary.

## Future work

- OCR for scanned PDFs and improved extraction of tables and page metadata.
- Streaming answers and richer rendering of formatted responses.
- Conversation search, renaming, and management across documents.
- Automated API integration tests and retrieval-quality evaluation.
- Production HTTPS reverse proxy, backups, and monitoring/alerting.
