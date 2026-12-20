# AI Chat with Vercel and Neon PostgreSQL

A Vite + React chat application backed by Neon PostgreSQL through Vercel Serverless Functions. Assistant replies come from OpenRouter, and every conversation and message is stored in Neon.

```text
React in the browser -> /api/chat and /api/conversations -> Neon PostgreSQL
                                                    \-> OpenRouter API
```

The browser never receives `DATABASE_URL` or the OpenRouter API key. Only the serverless functions read those variables.

## Requirements

- Node.js 20 or newer
- A Neon PostgreSQL database linked to the Vercel project
- An OpenRouter API key

## Setup

Install the dependencies:

```sh
npm install
```

Run the SQL in `db/schema.sql` in the Neon SQL Editor. It creates the `users`, `conversations`, and `messages` tables, their foreign keys, and the query indexes.

Link the project and pull the Vercel environment variables:

```sh
vercel link
vercel env pull .env.local
```

For local development without Vercel environment variables, copy `.env.example` to `.env.local` and fill in the values. `DATABASE_URL` must be the pooled Neon connection string. Add these variables to Vercel for Preview and Production as well:

- `DATABASE_URL`
- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL` (optional, defaults to `meta-llama/llama-3.3-70b-instruct`)
- `DEMO_USER_EMAIL` (optional, defaults to `demo@example.com`)
- `DEMO_USER_NAME` (optional, defaults to `Demo User`)

Start the Vite frontend and the API functions together:

```sh
npx vercel dev
```

A plain `npm run dev` starts Vite only, so requests to `/api/*` return a 404.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/conversations` | List the current user's conversations |
| `POST` | `/api/conversations` | Create a conversation |
| `GET` | `/api/conversations?id=1` | Load one conversation and its messages in chronological order |
| `DELETE` | `/api/conversations?id=1` | Delete a conversation and its messages |
| `POST` | `/api/chat` | Save the user message, request an OpenRouter reply, save the reply, and update the conversation |

`POST /api/chat` accepts `{ "question": "...", "conversationId": "1" }`. When `conversationId` is omitted, the function creates a conversation and derives its title from the first message.

Every query uses the Neon tagged-template form, which parameterizes user input. Every conversation query includes `user_id` from the server-side user lookup. Deleting a conversation relies on `ON DELETE CASCADE` to remove its messages.

## Security notes

This demo has no authentication. The server maps every request to the user configured by `DEMO_USER_EMAIL` and `DEMO_USER_NAME`, so it does not expose one visitor's conversations to another, but it is not a multi-user login system. Add real authentication and derive the user from the session before using the app with private data.

Before a public deployment, also add rate limiting and request size limits on the write endpoints, keep `DATABASE_URL` and `OPENROUTER_API_KEY` server-only, and never prefix either with `VITE_`.

## Deploy

```sh
vercel --prod
```

Vercel builds the Vite frontend and deploys the files under `api/` as serverless functions. Redeploy after changing environment variables.
