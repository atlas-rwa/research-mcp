import { promises as fs } from "node:fs";
import path from "node:path";

export interface ResearchDoc {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  status: "draft" | "published";
  date: string;
  body: string;
}

export interface ResearchMeta {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  status: string;
  date: string;
}

const RESEARCH_DIR =
  process.env.RESEARCH_DIR ?? path.join(process.cwd(), "research");

function parseFrontmatter(raw: string): {
  meta: Record<string, string>;
  body: string;
} {
  const meta: Record<string, string> = {};
  if (!raw.startsWith("---")) return { meta, body: raw };
  const end = raw.indexOf("\n---", 3);
  if (end === -1) return { meta, body: raw };
  const header = raw.slice(3, end).trim();
  const body = raw.slice(end + 4).replace(/^\n+/, "");
  for (const line of header.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (key) meta[key] = value;
  }
  return { meta, body };
}

function toDoc(slug: string, raw: string): ResearchDoc {
  const { meta, body } = parseFrontmatter(raw);
  return {
    slug,
    title: meta.title ?? slug,
    summary: meta.summary ?? "",
    tags: meta.tags
      ? meta.tags.split(",").map((t) => t.trim()).filter(Boolean)
      : [],
    status: meta.status === "draft" ? "draft" : "published",
    date: meta.date ?? "",
    body,
  };
}

export async function listDocs(): Promise<ResearchMeta[]> {
  let files: string[];
  try {
    files = await fs.readdir(RESEARCH_DIR);
  } catch {
    return [];
  }
  const docs: ResearchMeta[] = [];
  for (const file of files) {
    if (!file.endsWith(".md")) continue;
    const raw = await fs.readFile(path.join(RESEARCH_DIR, file), "utf8");
    const { body: _body, ...meta } = toDoc(file.replace(/\.md$/, ""), raw);
    docs.push(meta);
  }
  docs.sort((a, b) => (a.date < b.date ? 1 : -1));
  return docs;
}

export async function getDoc(slug: string): Promise<ResearchDoc | null> {
  const safe = slug.replace(/[^a-zA-Z0-9-_]/g, "");
  if (!safe) return null;
  try {
    const raw = await fs.readFile(
      path.join(RESEARCH_DIR, `${safe}.md`),
      "utf8"
    );
    return toDoc(safe, raw);
  } catch {
    return null;
  }
}

export interface SearchHit extends ResearchMeta {
  score: number;
  excerpt: string;
}

export async function searchDocs(
  query: string,
  limit = 10
): Promise<SearchHit[]> {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1);
  if (terms.length === 0) return [];

  let files: string[];
  try {
    files = await fs.readdir(RESEARCH_DIR);
  } catch {
    return [];
  }

  const hits: SearchHit[] = [];
  for (const file of files) {
    if (!file.endsWith(".md")) continue;
    const raw = await fs.readFile(path.join(RESEARCH_DIR, file), "utf8");
    const doc = toDoc(file.replace(/\.md$/, ""), raw);
    const haystackTitle = `${doc.title} ${doc.tags.join(" ")}`.toLowerCase();
    const haystackBody = `${doc.summary} ${doc.body}`.toLowerCase();

    let score = 0;
    let firstMatch = -1;
    for (const term of terms) {
      if (haystackTitle.includes(term)) score += 5;
      const bodyIdx = haystackBody.indexOf(term);
      if (bodyIdx !== -1) {
        score += 1;
        if (firstMatch === -1) firstMatch = bodyIdx;
      }
    }
    if (score === 0) continue;

    const start = Math.max(0, firstMatch - 80);
    const excerpt =
      firstMatch === -1
        ? doc.summary.slice(0, 200)
        : haystackBody.slice(start, start + 240).trim();

    const { body: _body, ...meta } = doc;
    hits.push({ ...meta, score, excerpt });
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

export async function saveDoc(input: {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  status: "draft" | "published";
  body: string;
}): Promise<ResearchMeta> {
  const safe = input.slug
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!safe) throw new Error("slug is empty after sanitizing");

  const date = new Date().toISOString().slice(0, 10);
  const frontmatter = [
    "---",
    `title: ${input.title}`,
    `summary: ${input.summary}`,
    `tags: ${input.tags.join(", ")}`,
    `status: ${input.status}`,
    `date: ${date}`,
    "---",
    "",
  ].join("\n");

  await fs.mkdir(RESEARCH_DIR, { recursive: true });
  await fs.writeFile(
    path.join(RESEARCH_DIR, `${safe}.md`),
    frontmatter + input.body.trim() + "\n",
    "utf8"
  );

  return {
    slug: safe,
    title: input.title,
    summary: input.summary,
    tags: input.tags,
    status: input.status,
    date,
  };
}
