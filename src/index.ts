#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getDoc, listDocs, saveDoc, searchDocs } from "./store.js";

const server = new McpServer({
  name: "atlas-research",
  version: "0.1.0",
});

server.tool(
  "list_research",
  "List all research documents in the Atlas RWA corpus. Returns slug, title, summary, tags, status, and date for each. Use get_research with a slug to read the full document.",
  {
    status: z
      .enum(["draft", "published", "all"])
      .optional()
      .describe("Filter by status. Defaults to all."),
    tag: z.string().optional().describe("Only return docs carrying this tag."),
  },
  async ({ status, tag }) => {
    let docs = await listDocs();
    if (status && status !== "all") {
      docs = docs.filter((d) => d.status === status);
    }
    if (tag) {
      const t = tag.toLowerCase();
      docs = docs.filter((d) => d.tags.some((x) => x.toLowerCase() === t));
    }
    return {
      content: [{ type: "text", text: JSON.stringify({ count: docs.length, docs }, null, 2) }],
    };
  }
);

server.tool(
  "get_research",
  "Fetch a single research document by slug, including its full markdown body.",
  {
    slug: z.string().describe("The document slug, as returned by list_research or search_research."),
  },
  async ({ slug }) => {
    const doc = await getDoc(slug);
    if (!doc) {
      return {
        content: [{ type: "text", text: `No research document found for slug "${slug}". Use list_research to see available slugs.` }],
        isError: true,
      };
    }
    return {
      content: [{ type: "text", text: JSON.stringify(doc, null, 2) }],
    };
  }
);

server.tool(
  "search_research",
  "Keyword search across the research corpus (titles, tags, summaries, and bodies). Returns ranked hits with an excerpt around the first match.",
  {
    query: z.string().describe("Search terms, e.g. 'tokenized treasury backing'."),
    limit: z.number().int().min(1).max(50).optional().describe("Max results, default 10."),
  },
  async ({ query, limit }) => {
    const hits = await searchDocs(query, limit ?? 10);
    return {
      content: [{ type: "text", text: JSON.stringify({ count: hits.length, hits }, null, 2) }],
    };
  }
);

server.tool(
  "add_research",
  "Save a new research document (or overwrite an existing one with the same slug) into the corpus as markdown with frontmatter.",
  {
    slug: z.string().describe("URL-safe identifier, e.g. 'tsla-x-backing-analysis'."),
    title: z.string().describe("Human readable title."),
    summary: z.string().describe("One or two sentence summary."),
    tags: z.array(z.string()).default([]).describe("Topic tags."),
    status: z.enum(["draft", "published"]).default("draft"),
    body: z.string().describe("Full markdown body of the research document."),
  },
  async ({ slug, title, summary, tags, status, body }) => {
    const meta = await saveDoc({ slug, title, summary, tags, status, body });
    return {
      content: [{ type: "text", text: JSON.stringify({ saved: meta }, null, 2) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("atlas research mcp server running on stdio");
}

main().catch((err) => {
  console.error("fatal:", err);
  process.exit(1);
});
