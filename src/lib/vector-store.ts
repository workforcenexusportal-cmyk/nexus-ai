import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/http";
import { rankBySimilarity } from "@/lib/knowledge-text";
import * as store from "@/lib/store";

/**
 * Chunk storage and similarity search. Uses Qdrant's REST API when QDRANT_URL is set; otherwise chunks
 * and their embeddings are kept in the main store and compared in process, which suits small corpora only.
 */

export type Chunk = { tenantId: string; documentId: string; title: string; position: number; text: string; vector: number[] };
export type Match = { documentId: string; title: string; position: number; text: string; score: number };

type StoredChunk = { documentId: string; title: string; position: number; text: string; embedding: unknown };
type QdrantHit = { score?: number; payload?: Record<string, unknown> | null };

const FALLBACK_SCAN_LIMIT = 5000;
const UPSERT_BATCH_SIZE = 100;
const REQUEST_TIMEOUT_MS = 15_000;

function qdrantUrl(): string | null {
  const url = process.env.QDRANT_URL?.trim();
  return url ? url.replace(/\/+$/, "") : null;
}

function collectionPath(): string {
  return `/collections/${encodeURIComponent(process.env.QDRANT_COLLECTION?.trim() || "nexus_chunks")}`;
}

function failure(detail: string, cause?: unknown): ApiError {
  console.error(`Qdrant: ${detail}`, cause ?? "");
  return new ApiError("VECTOR_STORE_ERROR", 502);
}

async function qdrant(path: string, method: "GET" | "PUT" | "POST", body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.QDRANT_API_KEY) headers["api-key"] = process.env.QDRANT_API_KEY;
  try {
    return await fetch(`${qdrantUrl()}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    throw failure(`${method} ${path} could not be sent`, error);
  }
}

function tenantFilter(tenantId: string, documentId?: string) {
  const must = [{ key: "tenantId", match: { value: tenantId } }];
  if (documentId) must.push({ key: "documentId", match: { value: documentId } });
  return { must };
}

let collectionReady: Promise<void> | undefined;

async function createCollection(vectorSize: number): Promise<void> {
  const existing = await qdrant(collectionPath(), "GET");
  if (existing.ok) return;
  if (existing.status !== 404) throw failure(`collection lookup returned ${existing.status}`);
  const created = await qdrant(collectionPath(), "PUT", { vectors: { size: vectorSize, distance: "Cosine" } });
  // 409 means another instance created it at the same moment.
  if (!created.ok && created.status !== 409) throw failure(`collection creation returned ${created.status}`);
  for (const field of ["tenantId", "documentId"]) {
    const indexed = await qdrant(`${collectionPath()}/index?wait=true`, "PUT", { field_name: field, field_schema: "keyword" });
    if (!indexed.ok) throw failure(`payload index for ${field} returned ${indexed.status}`);
  }
}

function ensureCollection(vectorSize: number): Promise<void> {
  collectionReady ??= createCollection(vectorSize).catch(error => {
    collectionReady = undefined;
    throw error;
  });
  return collectionReady;
}

export async function upsertChunks(chunks: Chunk[]): Promise<void> {
  if (chunks.length === 0) return;
  if (!qdrantUrl()) {
    for (const chunk of chunks) {
      await store.insert("documentChunk", { tenantId: chunk.tenantId, documentId: chunk.documentId, title: chunk.title, position: chunk.position, text: chunk.text, embedding: chunk.vector });
    }
    return;
  }
  await ensureCollection(chunks[0].vector.length);
  for (let start = 0; start < chunks.length; start += UPSERT_BATCH_SIZE) {
    const points = chunks.slice(start, start + UPSERT_BATCH_SIZE).map(chunk => ({
      id: randomUUID(),
      vector: chunk.vector,
      payload: { tenantId: chunk.tenantId, documentId: chunk.documentId, title: chunk.title, position: chunk.position, text: chunk.text },
    }));
    const response = await qdrant(`${collectionPath()}/points?wait=true`, "PUT", { points });
    if (!response.ok) throw failure(`point upsert returned ${response.status}`);
  }
}

/** Returns the chunks most similar to `vector`, restricted to one workspace. */
export async function searchChunks(tenantId: string, vector: number[], limit: number): Promise<Match[]> {
  if (!qdrantUrl()) {
    const rows = await store.findMany<StoredChunk>("documentChunk", { tenantId }, { take: FALLBACK_SCAN_LIMIT });
    const ranked = rankBySimilarity(vector, rows, row => (Array.isArray(row.embedding) ? (row.embedding as number[]) : []), limit);
    return ranked.map(({ item, score }) => ({ documentId: item.documentId, title: item.title, position: item.position, text: item.text, score }));
  }
  const response = await qdrant(`${collectionPath()}/points/search`, "POST", { vector, limit, with_payload: true, filter: tenantFilter(tenantId) });
  // The collection is created on first upload, so 404 just means nothing has been indexed yet.
  if (response.status === 404) return [];
  if (!response.ok) throw failure(`search returned ${response.status}`);
  const payload = (await response.json().catch(() => null)) as { result?: QdrantHit[] } | null;
  return (payload?.result ?? []).map(hit => ({
    documentId: String(hit.payload?.documentId ?? ""),
    title: String(hit.payload?.title ?? ""),
    position: Number(hit.payload?.position ?? 0),
    text: String(hit.payload?.text ?? ""),
    score: hit.score ?? 0,
  }));
}

export async function deleteDocumentChunks(tenantId: string, documentId: string): Promise<void> {
  if (!qdrantUrl()) {
    await store.remove("documentChunk", { tenantId, documentId });
    return;
  }
  const response = await qdrant(`${collectionPath()}/points/delete?wait=true`, "POST", { filter: tenantFilter(tenantId, documentId) });
  if (!response.ok && response.status !== 404) throw failure(`point delete returned ${response.status}`);
}
