# research-mcp

MCP server that exposes the Atlas RWA research corpus to other agents. Any MCP capable client (Claude Code, Claude Desktop, custom agents) can connect over stdio and list, read, search, and add research documents.

## Tools

- `list_research`: list all documents (filter by `status` or `tag`)
- `get_research`: fetch a full document by slug
- `search_research`: ranked keyword search across titles, tags, summaries, and bodies
- `add_research`: save a new document into the corpus

## Corpus format

Documents live in `research/` as markdown files with frontmatter:

```markdown
---
title: My analysis
summary: Short summary used in listings and search.
tags: treasuries, backing
status: published
date: 2026-08-17
---
Full markdown body here.
```

The filename (minus `.md`) is the slug. Set `RESEARCH_DIR` to point the server at a different corpus location.

## Setup

```bash
npm install
npm run build
```

## Connect a client

Claude Code:

```bash
claude mcp add atlas-research -- node /path/to/research-mcp/dist/index.js
```

Or in any MCP client config:

```json
{
  "mcpServers": {
    "atlas-research": {
      "command": "node",
      "args": ["/path/to/research-mcp/dist/index.js"],
      "env": { "RESEARCH_DIR": "/path/to/research-mcp/research" }
    }
  }
}
```
