import {
  getCurrentUser,
  getSql,
  normalizeModel,
  parseId,
  serializeConversation,
  serializeMessage,
} from "./_lib/db.js";

export default async function handler(request, response) {
  try {
    const sql = getSql();
    const user = await getCurrentUser(sql);
    const query = request.query || {};

    if (request.method === "GET") {
      const rawId = query.id;

      if (rawId !== undefined && rawId !== "") {
        const conversationId = parseId(rawId);

        if (!conversationId) {
          return response.status(400).json({ error: "Invalid conversation id" });
        }

        const conversations = await sql`
          SELECT id, title, model, created_at, updated_at
          FROM conversations
          WHERE id = ${conversationId} AND user_id = ${user.id}
        `;

        if (conversations.length === 0) {
          return response.status(404).json({ error: "Conversation not found" });
        }

        const messages = await sql`
          SELECT id, role, content, created_at
          FROM messages
          WHERE conversation_id = ${conversationId}
          ORDER BY created_at ASC, id ASC
        `;

        return response.status(200).json({
          conversation: serializeConversation(conversations[0]),
          messages: messages.map(serializeMessage),
        });
      }

      const conversations = await sql`
        SELECT id, title, model, created_at, updated_at
        FROM conversations
        WHERE user_id = ${user.id}
        ORDER BY updated_at DESC, id DESC
      `;

      return response.status(200).json(conversations.map(serializeConversation));
    }

    if (request.method === "POST") {
      const body = request.body || {};
      const rawTitle = typeof body.title === "string" ? body.title.trim() : "";
      const title = rawTitle ? rawTitle.slice(0, 200) : "New conversation";
      const model = normalizeModel(body.model);

      const rows = await sql`
        INSERT INTO conversations (user_id, title, model)
        VALUES (${user.id}, ${title}, ${model})
        RETURNING id, title, model, created_at, updated_at
      `;

      return response.status(201).json(serializeConversation(rows[0]));
    }

    if (request.method === "DELETE") {
      const body = request.body || {};
      const conversationId = parseId(query.id ?? body.id);

      if (!conversationId) {
        return response.status(400).json({ error: "Invalid conversation id" });
      }

      const rows = await sql`
        DELETE FROM conversations
        WHERE id = ${conversationId} AND user_id = ${user.id}
        RETURNING id
      `;

      if (rows.length === 0) {
        return response.status(404).json({ error: "Conversation not found" });
      }

      return response.status(200).json({ deleted: true, id: String(rows[0].id) });
    }

    response.setHeader("Allow", "GET, POST, DELETE");
    return response.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Conversations request failed:", error);

    if (error.message === "DATABASE_URL is not configured") {
      return response.status(500).json({ error: "DATABASE_URL is not configured" });
    }

    return response.status(500).json({ error: "Database request failed" });
  }
}
