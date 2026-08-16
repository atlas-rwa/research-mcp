import { config } from "./config.js";

/** Client for a running ATLAS agent deployment. The agent publishes one
 *  research atlas per cycle to its JSON API; these calls read that feed and
 *  its observation history. All tools degrade gracefully when ATLAS_API_URL
 *  is not set. */

export function atlasConfigured(): boolean {
  return Boolean(config.atlasApiUrl);
}

const NOT_CONFIGURED = {
  note: "ATLAS_API_URL is not set, so the published research feed is not available. Live market, TVL, and on-chain tools still work.",
};

async function api<T>(path: string): Promise<T> {
  const res = await fetch(`${config.atlasApiUrl}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`ATLAS API ${res.status} for ${path}`);
  return (await res.json()) as T;
}

interface AtlasPost {
  id: string;
  ts: string;
  type: string;
  content: string;
  model: string;
  steps: number;
  durationMs: number;
}

export async function listAtlases(limit: number): Promise<unknown> {
  if (!atlasConfigured()) return NOT_CONFIGURED;
  const posts = await api<AtlasPost[]>(`/api/posts?limit=${limit}`);
  return {
    count: posts.length,
    atlases: posts.map((p) => ({
      id: p.id,
      ts: p.ts,
      type: p.type,
      content: p.content,
    })),
  };
}

export async function observationHistory(
  key: string,
  limit: number
): Promise<unknown> {
  if (!atlasConfigured()) return NOT_CONFIGURED;
  const snapshots = await api<unknown[]>(
    `/api/snapshots?key=${encodeURIComponent(key)}&limit=${limit}`
  );
  return { key, count: Array.isArray(snapshots) ? snapshots.length : 0, snapshots };
}

export async function agentStatus(): Promise<unknown> {
  if (!atlasConfigured()) return NOT_CONFIGURED;
  return api<unknown>("/api/status");
}
