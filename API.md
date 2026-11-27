# API reference summary

The backend is a JSON REST API. When running locally, the base URL is
`http://localhost:8000`; OpenAPI documentation is available at `/docs` and
`/redoc`.

## Authentication

All endpoints require a bearer access token except `GET /health`,
`POST /auth/signup`, and `POST /auth/login`. Send the token in the header:

```http
Authorization: Bearer <access_token>
```

Tokens expire after `ACCESS_TOKEN_EXPIRE_MINUTES` (60 minutes by default).
Protected endpoints return `401 Unauthorized` for missing, invalid, or expired
credentials. Validation errors generally use FastAPI's `422 Unprocessable
Entity` response format.

## Endpoints

| Method and path | Auth | Description | Success |
| --- | --- | --- | --- |
| `GET /health` | No | Checks API/database availability. | `200` |
| `POST /auth/signup` | No | Create an account and return an access token. | `201` |
| `POST /auth/login` | No | Authenticate and return an access token. | `200` |
| `GET /users/me` | Yes | Get the authenticated user's profile. | `200` |
| `POST /documents/upload` | Yes | Upload and index a PDF (`multipart/form-data`, field `file`). | `201` |
| `GET /documents` | Yes | List the authenticated user's documents, newest first. | `200` |
| `DELETE /documents/{document_id}` | Yes | Delete a document, its stored PDF, and indexed chunks. | `204` |
| `POST /chat` | Yes | Ask a question about a document. | `200` |
| `GET /chat/{document_id}` | Yes | Retrieve that document's saved messages in chronological order. | `200` |

## Request and response shapes

### Signup and login

Both authentication endpoints accept JSON:

```json
{
  "email": "reader@example.com",
  "password": "at-least-8-characters",
  "full_name": "A Reader"
}
```

`full_name` is optional for signup and is ignored by login. Passwords must be
8–128 characters for signup. A successful response contains:

```json
{
  "access_token": "<jwt>",
  "token_type": "bearer",
  "user": {
    "id": "<uuid>",
    "email": "reader@example.com",
    "full_name": "A Reader",
    "created_at": "<ISO-8601 datetime>"
  }
}
```

Duplicate signup email addresses return `409 Conflict`; invalid login
credentials return `401 Unauthorized`.

### Documents

Upload a PDF as multipart form data:

```sh
curl -X POST http://localhost:8000/documents/upload \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -F "file=@./document.pdf"
```

The filename must end in `.pdf`, the content must have a PDF signature, and
the configured upload limit is 10 MB by default. Upload extracts text and
creates embeddings before saving the document. The document response includes
`id`, `filename`, `content_type`, `storage_provider`, `storage_key`,
`local_path`, `size_bytes`, and `created_at`.

Possible upload errors include `400` for invalid file type/content, `413` when
the file is too large, `422` when text extraction fails, `502` for an upstream
AI or storage error, and `503` when Gemini is not configured.

### Chat

Send a non-empty question (maximum 4,000 characters) with a document UUID:

```json
{
  "document_id": "<uuid>",
  "question": "What are the main conclusions?"
}
```

The response contains the generated answer and up to four retrieved source
passages:

```json
{
  "answer": "The document concludes that ...",
  "source_chunks": [
    {
      "chunk_id": "<uuid>",
      "chunk_index": 2,
      "source_number": 1,
      "content": "Relevant text from the PDF...",
      "similarity_score": 0.87
    }
  ]
}
```

Successful questions and answers are persisted. `GET /chat/{document_id}`
returns an array of messages with `id`, `role` (`user` or `assistant`),
`content`, `created_at`, and `source_chunks`. User messages have an empty source
list.

Chat requests return `404` when the document is missing or not owned by the
authenticated user, `409` if the document has no indexed chunks, `422` for
invalid input, `502` for an upstream Gemini error, or `503` when Gemini is not
configured.

## Common error responses

FastAPI errors use a JSON object with a `detail` property, for example:

```json
{
  "detail": "Document not found"
}
```
