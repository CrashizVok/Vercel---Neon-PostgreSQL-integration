import {
  deriveTitle,
  getCurrentUser,
  getSql,
  normalizeModel,
  parseId,
  serializeConversation,
  serializeMessage,
} from "./_lib/db.js";

const MAX_QUESTION_LENGTH = 4000;

async function requestOpenRouter(model, messages) {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    const error = new Error("OPENROUTER_API_KEY is not configured");
    error.statusCode = 500;
    throw error;
  }

  const openRouterResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "X-Title": "AI Chat",
    },
    body: JSON.stringify({ model, messages }),
  });

  if (!openRouterResponse.ok) {
    const details = await openRouterResponse.text().catch(() => "");
    console.error("OpenRouter request failed:", openRouterResponse.status, details);
    const error = new Error("AI request failed");
    error.statusCode = 502;
    throw error;
  }

  const data = await openRouterResponse.json();
  const content = data?.choices?.[0]?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    const error = new Error("AI response was empty");
    error.statusCode = 502;
    throw error;
  }

  return content.trim();
}

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = request.body || {};
    const rawQuestion = body.question ?? body.message;
    const question = typeof rawQuestion === "string" ? rawQuestion.trim() : "";

    if (!question || question.length > MAX_QUESTION_LENGTH) {
      return response.status(400).json({
        error: `Question must contain 1 to ${MAX_QUESTION_LENGTH} characters`,
      });
    }

    const rawConversationId = body.conversationId;
    let conversationId = null;

    if (rawConversationId !== undefined && rawConversationId !== null && rawConversationId !== "") {
      conversationId = parseId(rawConversationId);

      if (!conversationId) {
        return response.status(400).json({ error: "Invalid conversation id" });
      }
    }

    const sql = getSql();
    const user = await getCurrentUser(sql);
    let conversation = null;
    let existingMessages = [];

    if (conversationId) {
      const rows = await sql`
        SELECT id, title, model, created_at, updated_at
        FROM conversations
        WHERE id = ${conversationId} AND user_id = ${user.id}
      `;

      if (rows.length === 0) {
        return response.status(404).json({ error: "Conversation not found" });
      }

      conversation = rows[0];

      existingMessages = await sql`
        SELECT role, content
        FROM messages
        WHERE conversation_id = ${conversationId}
        ORDER BY created_at ASC, id ASC
      `;
    }

    const model = normalizeModel(conversation?.model);
    const history = existingMessages.map((message) => ({
      role: message.role,
      content: message.content,
    }));
    const answer = await requestOpenRouter(model, [
      ...history,
      { role: "user", content: question },
    ]);

    const isNewConversation = !conversation;

    if (isNewConversation) {
      const rows = await sql`
        INSERT INTO conversations (user_id, title, model)
        VALUES (${user.id}, ${deriveTitle(question)}, ${model})
        RETURNING id, title, model, created_at, updated_at
      `;

      conversation = rows[0];
      conversationId = String(conversation.id);
    }

    const updateConversation =
      !isNewConversation && existingMessages.length === 0
        ? sql`
            UPDATE conversations
            SET title = ${deriveTitle(question)}, updated_at = NOW()
            WHERE id = ${conversationId} AND user_id = ${user.id}
            RETURNING id, title, model, created_at, updated_at
          `
        : sql`
            UPDATE conversations
            SET updated_at = NOW()
            WHERE id = ${conversationId} AND user_id = ${user.id}
            RETURNING id, title, model, created_at, updated_at
          `;

    let results;

    try {
      results = await sql.transaction([
        sql`
          INSERT INTO messages (conversation_id, role, content)
          VALUES (${conversationId}, 'user', ${question})
          RETURNING id, role, content, created_at
        `,
        sql`
          INSERT INTO messages (conversation_id, role, content)
          VALUES (${conversationId}, 'assistant', ${answer})
          RETURNING id, role, content, created_at
        `,
        updateConversation,
      ]);
    } catch (error) {
      if (isNewConversation) {
        try {
          await sql`
            DELETE FROM conversations
            WHERE id = ${conversationId} AND user_id = ${user.id}
          `;
        } catch (cleanupError) {
          console.error("Could not remove empty conversation:", cleanupError);
        }
      }

      throw error;
    }

    const [userRows, assistantRows, conversationRows] = results;

    return response.status(isNewConversation ? 201 : 200).json({
      conversation: serializeConversation(conversationRows[0]),
      userMessage: serializeMessage(userRows[0]),
      assistantMessage: serializeMessage(assistantRows[0]),
    });
  } catch (error) {
    console.error("Chat request failed:", error);

    if (error.message === "DATABASE_URL is not configured") {
      return response.status(500).json({ error: "DATABASE_URL is not configured" });
    }

    if (error.message === "OPENROUTER_API_KEY is not configured") {
      return response.status(500).json({
        error: "OPENROUTER_API_KEY is not configured",
      });
    }

    if (error.statusCode === 502) {
      return response.status(502).json({ error: "AI request failed" });
    }

    return response.status(500).json({ error: "Chat request failed" });
  }
}
