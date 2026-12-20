import { neon } from "@neondatabase/serverless";

export function getSql() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    const error = new Error("DATABASE_URL is not configured");
    error.statusCode = 500;
    throw error;
  }

  return neon(connectionString);
}

export function parseId(value) {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const text = String(value).trim();

  if (!/^[1-9]\d*$/.test(text)) {
    return null;
  }

  return text;
}

export function serializeConversation(row) {
  return {
    id: String(row.id),
    title: row.title,
    model: row.model,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeMessage(row) {
  return {
    id: String(row.id),
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  };
}

export async function getCurrentUser(sql) {
  const email = process.env.DEMO_USER_EMAIL || "demo@example.com";
  const displayName = process.env.DEMO_USER_NAME || "Demo User";

  const rows = await sql`
    INSERT INTO users (display_name, email)
    VALUES (${displayName}, ${email})
    ON CONFLICT (email)
    DO UPDATE SET display_name = EXCLUDED.display_name
    RETURNING id, display_name, email, created_at
  `;

  const user = rows[0];

  return { ...user, id: String(user.id) };
}

export function deriveTitle(message) {
  const singleLine = message.replace(/\s+/g, " ").trim();

  if (!singleLine) {
    return "New conversation";
  }

  return singleLine.length > 80 ? `${singleLine.slice(0, 77)}...` : singleLine;
}

export function normalizeModel(value) {
  const fallback =
    process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct";

  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 100) : fallback;
}
