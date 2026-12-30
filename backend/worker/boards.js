import { ApiError, corsHeaders, json, ok, readBody } from "./http.js";

const ITEM_TYPES = ["note", "todo", "code", "link", "image"];
const isNum = (n) => Number.isFinite(n);
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v) => typeof v === "string";
const isValidId = (v) => isStr(v) && v.trim().length > 0 && v.length <= 64;
const DEFAULT_STYLE = {
  shape: "straight",
  color: "default",
  width: 2,
  dash: "solid",
  startArrow: "none",
  endArrow: "arrow",
};
const STYLE_RULES = {
  shape: ["straight", "arc", "curve", "elbow"],
  color: ["default", "red", "yellow", "blue"],
  dash: ["solid", "dashed", "dotted"],
  startArrow: ["none", "arrow"],
  endArrow: ["none", "arrow"],
};

const toBoard = (r) => ({
  id: r.id,
  _id: r.id,
  owner: r.owner,
  parentBoard: r.parent_board ?? null,
  title: r.title,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const parseJson = (str, fallback) => {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
};

const toCard = (r) => ({
  id: r.id,
  type: r.type,
  x: r.x,
  y: r.y,
  w: r.w,
  h: r.h,
  z: r.z,
  content: parseJson(r.content, {}),
});

const toEdge = (r) => ({
  id: r.id,
  fromId: r.from_id,
  toId: r.to_id,
  style: { ...DEFAULT_STYLE, ...parseJson(r.style, {}) },
});

const validateContent = (type, content) => {
  if (!isObj(content)) throw new ApiError(400, "content must be an object");
  switch (type) {
    case "note":
      if (!isStr(content.text)) throw new ApiError(400, "note.text must be a string");
      break;
    case "todo":
      if (!isStr(content.title) || !Array.isArray(content.items)) {
        throw new ApiError(400, "todo.title and todo.items are required");
      }
      if (!content.items.every((it) => isObj(it) && isStr(it.id) && isStr(it.text) && typeof it.done === "boolean")) {
        throw new ApiError(400, "each todo item needs id, text and done");
      }
      break;
    case "code":
      if (!isStr(content.language) || !isStr(content.code)) {
        throw new ApiError(400, "code.language and code.code must be strings");
      }
      break;
    case "link":
      if (!isStr(content.url) || !isStr(content.title)) {
        throw new ApiError(400, "link.url and link.title must be strings");
      }
      break;
    case "image":
      if (!isStr(content.url)) throw new ApiError(400, "image.url must be a string");
      break;
    default:
      throw new ApiError(400, "Unknown card type");
  }
};

const validateStyle = (style) => {
  if (!isObj(style)) throw new ApiError(400, "style must be an object");
  const clean = {};
  for (const [key, allowed] of Object.entries(STYLE_RULES)) {
    if (style[key] !== undefined) {
      if (!allowed.includes(style[key])) throw new ApiError(400, `Invalid style.${key}`);
      clean[key] = style[key];
    }
  }
  if (style.width !== undefined) {
    if (!isNum(style.width) || style.width < 1 || style.width > 12) {
      throw new ApiError(400, "style.width must be a number from 1 to 12");
    }
    clean.width = style.width;
  }
  return clean;
};

export const handleApi = async (request, env, path, user) => {
  const now = new Date().toISOString();
  const owner = user.id;

  // GET /api/health
  if (path === "/health" && request.method === "GET") {
    return ok({ status: "ok" }, "ok");
  }

  // ----- BOARDS -----
  if (path === "/boards" && request.method === "POST") {
    const body = await readBody(request);
    const title = text(body.title);
    const parentBoard = body.parentBoard === undefined ? null : body.parentBoard;
    if (!title) throw new ApiError(400, "A valid title is required");
    if (title.length > 100) throw new ApiError(400, "Title cannot exceed 100 characters");
    if (parentBoard !== null) {
      const parent = await env.DB.prepare("SELECT id FROM boards WHERE id = ? AND owner = ?")
        .bind(parentBoard, owner).first();
      if (!parent) throw new ApiError(404, "Parent board not found");
    }
    const last = await env.DB.prepare(
      "SELECT MAX(sort_order) AS maxOrder FROM boards WHERE owner = ? AND parent_board IS ?"
    ).bind(owner, parentBoard).first();
    const order = (last?.maxOrder ?? -1) + 1;
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO boards (id, owner, parent_board, title, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, owner, parentBoard, title, order, now, now).run();
    const row = await env.DB.prepare("SELECT * FROM boards WHERE id = ?").bind(id).first();
    return ok(toBoard(row), "Board created successfully", 201);
  }

  if (path === "/boards" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT * FROM boards WHERE owner = ? ORDER BY sort_order ASC"
    ).bind(owner).all();
    return ok(results.map(toBoard), "Boards Fetched Successfully");
  }

  const boardMatch = /^\/boards\/([^/]+)$/.exec(path);
  if (boardMatch) {
    const id = boardMatch[1];
    const board = await env.DB.prepare("SELECT * FROM boards WHERE id = ? AND owner = ?")
      .bind(id, owner).first();
    if (!board) throw new ApiError(404, "Board not found");

    if (request.method === "GET") {
      const [items, edges] = await Promise.all([
        env.DB.prepare("SELECT * FROM items WHERE board = ?").bind(id).all(),
        env.DB.prepare("SELECT * FROM edges WHERE board = ?").bind(id).all(),
      ]);
      return ok(
        { board: toBoard(board), cards: items.results.map(toCard), edges: edges.results.map(toEdge) },
        "Board fetched"
      );
    }

    if (request.method === "PATCH") {
      const body = await readBody(request);
      const updates = [];
      const values = [];
      if (body.title !== undefined) {
        const title = text(body.title);
        if (!title || title.length > 100) throw new ApiError(400, "Invalid title");
        updates.push("title = ?"); values.push(title);
      }
      if (body.order !== undefined) {
        if (!isNum(body.order)) throw new ApiError(400, "Invalid order");
        updates.push("sort_order = ?"); values.push(body.order);
      }
      if (body.parentBoard !== undefined) {
        if (body.parentBoard !== null) {
          const newParent = await env.DB.prepare(
            "SELECT * FROM boards WHERE id = ? AND owner = ?"
          ).bind(body.parentBoard, owner).first();
          if (!newParent) throw new ApiError(404, "Parent board not found");
          let current = newParent;
          while (current) {
            if (current.id === id) throw new ApiError(400, "A board cannot be moved inside itself");
            current = current.parent_board
              ? await env.DB.prepare("SELECT * FROM boards WHERE id = ? AND owner = ?")
                  .bind(current.parent_board, owner).first()
              : null;
          }
        }
        updates.push("parent_board = ?"); values.push(body.parentBoard);
      }
      if (updates.length === 0) throw new ApiError(400, "Nothing to update");
      updates.push("updated_at = ?"); values.push(now);
      values.push(id, owner);
      await env.DB.prepare(`UPDATE boards SET ${updates.join(", ")} WHERE id = ? AND owner = ?`)
        .bind(...values).run();
      const updated = await env.DB.prepare("SELECT * FROM boards WHERE id = ?").bind(id).first();
      return ok(toBoard(updated), "Board updated");
    }

    if (request.method === "DELETE") {
      const { results: all } = await env.DB.prepare(
        "SELECT id, parent_board FROM boards WHERE owner = ?"
      ).bind(owner).all();
      const ids = [id];
      for (let i = 0; i < ids.length; i++) {
        for (const b of all) {
          if (b.parent_board === ids[i]) ids.push(b.id);
        }
      }
      const placeholders = ids.map(() => "?").join(",");
      await env.DB.prepare(`DELETE FROM edges WHERE board IN (${placeholders})`).bind(...ids).run();
      await env.DB.prepare(`DELETE FROM items WHERE board IN (${placeholders})`).bind(...ids).run();
      await env.DB.prepare(`DELETE FROM boards WHERE id IN (${placeholders}) AND owner = ?`)
        .bind(...ids, owner).run();
      return ok({ deletedBoards: ids.length }, "Board deleted");
    }
  }

  // ----- ITEMS -----
  const itemCreate = /^\/boards\/([^/]+)\/items$/.exec(path);
  if (itemCreate && request.method === "POST") {
    const boardId = itemCreate[1];
    const board = await env.DB.prepare("SELECT id FROM boards WHERE id = ? AND owner = ?")
      .bind(boardId, owner).first();
    if (!board) throw new ApiError(404, "Board not found");
    const body = await readBody(request);
    const { id, type, x, y, w, h, content } = body;
    const z = body.z ?? 0;
    if (!isValidId(id)) throw new ApiError(400, "Invalid item id");
    if (!ITEM_TYPES.includes(type)) throw new ApiError(400, "Invalid item type");
    if (![x, y, w, h, z].every(isNum) || w <= 0 || h <= 0) {
      throw new ApiError(400, "x, y, w, h and z must be valid numbers");
    }
    validateContent(type, content);
    await env.DB.prepare(
      `INSERT INTO items (id, board, type, x, y, w, h, z, content, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, boardId, type, x, y, w, h, z, JSON.stringify(content), now, now).run();
    const row = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first();
    return ok(toCard(row), "Item created", 201);
  }

  const itemMatch = /^\/items\/([^/]+)$/.exec(path);
  if (itemMatch) {
    const id = itemMatch[1];
    if (!isValidId(id)) throw new ApiError(400, "Invalid item id");
    const item = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first();
    const board = item
      ? await env.DB.prepare("SELECT id FROM boards WHERE id = ? AND owner = ?")
          .bind(item.board, owner).first()
      : null;
    if (!item || !board) throw new ApiError(404, "Item not found");

    if (request.method === "PATCH") {
      const body = await readBody(request);
      const updates = [];
      const values = [];
      for (const key of ["x", "y", "w", "h", "z"]) {
        if (body[key] !== undefined) {
          if (!isNum(body[key])) throw new ApiError(400, `${key} must be a number`);
          if ((key === "w" || key === "h") && body[key] <= 0) {
            throw new ApiError(400, "w and h must be greater than 0");
          }
          updates.push(`${key} = ?`); values.push(body[key]);
        }
      }
      if (body.content !== undefined) {
        validateContent(item.type, body.content);
        updates.push("content = ?"); values.push(JSON.stringify(body.content));
      }
      if (updates.length === 0) throw new ApiError(400, "Nothing to update");
      updates.push("updated_at = ?"); values.push(now);
      values.push(id);
      await env.DB.prepare(`UPDATE items SET ${updates.join(", ")} WHERE id = ?`).bind(...values).run();
      const row = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first();
      return ok(toCard(row), "Item updated");
    }

    if (request.method === "DELETE") {
      await env.DB.prepare("DELETE FROM edges WHERE board = ? AND (from_id = ? OR to_id = ?)")
        .bind(item.board, id, id).run();
      await env.DB.prepare("DELETE FROM items WHERE id = ?").bind(id).run();
      return ok({}, "Item deleted");
    }
  }

  // ----- EDGES -----
  const edgeCreate = /^\/boards\/([^/]+)\/edges$/.exec(path);
  if (edgeCreate && request.method === "POST") {
    const boardId = edgeCreate[1];
    const board = await env.DB.prepare("SELECT id FROM boards WHERE id = ? AND owner = ?")
      .bind(boardId, owner).first();
    if (!board) throw new ApiError(404, "Board not found");
    const body = await readBody(request);
    const { id, fromId, toId, style } = body;
    if (!isValidId(id) || !isValidId(fromId) || !isValidId(toId)) {
      throw new ApiError(400, "Invalid id");
    }
    if (fromId === toId) throw new ApiError(400, "An arrow cannot connect a card to itself");
    const { results: cards } = await env.DB.prepare(
      "SELECT id FROM items WHERE board = ? AND id IN (?, ?)"
    ).bind(boardId, fromId, toId).all();
    if (cards.length !== 2) throw new ApiError(400, "Both cards must exist on this board");
    const dup = await env.DB.prepare(
      "SELECT id FROM edges WHERE board = ? AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))"
    ).bind(boardId, fromId, toId, toId, fromId).first();
    if (dup) throw new ApiError(409, "These cards are already connected");
    const cleanStyle = style !== undefined ? validateStyle(style) : {};
    await env.DB.prepare(
      `INSERT INTO edges (id, board, from_id, to_id, style, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, boardId, fromId, toId, JSON.stringify(cleanStyle), now, now).run();
    const row = await env.DB.prepare("SELECT * FROM edges WHERE id = ?").bind(id).first();
    return ok(toEdge(row), "Edge created", 201);
  }

  const edgeMatch = /^\/edges\/([^/]+)$/.exec(path);
  if (edgeMatch) {
    const id = edgeMatch[1];
    if (!isValidId(id)) throw new ApiError(400, "Invalid edge id");
    const edge = await env.DB.prepare("SELECT * FROM edges WHERE id = ?").bind(id).first();
    const board = edge
      ? await env.DB.prepare("SELECT id FROM boards WHERE id = ? AND owner = ?")
          .bind(edge.board, owner).first()
      : null;
    if (!edge || !board) throw new ApiError(404, "Edge not found");

    if (request.method === "PATCH") {
      const body = await readBody(request);
      const clean = validateStyle(body.style);
      if (Object.keys(clean).length === 0) throw new ApiError(400, "Nothing to update");
      const merged = { ...parseJson(edge.style, {}), ...clean };
      await env.DB.prepare("UPDATE edges SET style = ?, updated_at = ? WHERE id = ?")
        .bind(JSON.stringify(merged), now, id).run();
      const row = await env.DB.prepare("SELECT * FROM edges WHERE id = ?").bind(id).first();
      return ok(toEdge(row), "Edge updated");
    }

    if (request.method === "DELETE") {
      await env.DB.prepare("DELETE FROM edges WHERE id = ?").bind(id).run();
      return ok({}, "Edge deleted");
    }
  }

  return null;
};
