# Using Querystorm from AI assistants

Querystorm gives AI assistants a way to **show** a system design instead of only describing it. The assistant writes the architecture as a few lines of text, Querystorm simulates it, and the user gets:

- the numbers at the busiest hour and over a whole day: requests per second, p99 latency, success rate, monthly cost;
- what happens when a zone or a whole region fails;
- the breaking point as traffic grows, and which part gives first;
- plain-language **pros and cons** of the design;
- a **Mermaid flowchart** with live numbers on it;
- a **live link** that opens the design animated in the browser, where the user can change any setting, break things and see the bill.

Everything is free, with no account and no API key.

## Connect it

The MCP server is remote, speaks Streamable HTTP and needs no authentication:

[![Add to Cursor](https://img.shields.io/badge/Add_to-Cursor-000?logo=cursor)](https://cursor.com/en/install-mcp?name=querystorm&config=eyJ1cmwiOiJodHRwczovL3F1ZXJ5c3Rvcm0udmVyY2VsLmFwcC9hcGkvbWNwIn0%3D) [![Install in VS Code](https://img.shields.io/badge/Install_in-VS_Code-0098FF?logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=querystorm&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fquerystorm.vercel.app%2Fapi%2Fmcp%22%7D)

```
https://querystorm.vercel.app/api/mcp
```

| Client | How to add it |
|---|---|
| Claude (web, desktop, mobile) | Settings → Connectors → Add custom connector, then paste the URL above. |
| Claude Code | `claude mcp add --transport http querystorm https://querystorm.vercel.app/api/mcp` |
| Cursor | Add to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project): `{ "mcpServers": { "querystorm": { "url": "https://querystorm.vercel.app/api/mcp" } } }` |
| VS Code (Copilot agent mode) | Add to `.vscode/mcp.json`: `{ "servers": { "querystorm": { "type": "http", "url": "https://querystorm.vercel.app/api/mcp" } } }` |
| Windsurf | Add to `~/.codeium/windsurf/mcp_config.json`: `{ "mcpServers": { "querystorm": { "serverUrl": "https://querystorm.vercel.app/api/mcp" } } }` |
| ChatGPT | With developer mode on, add a connector with the URL above. For a custom GPT, add an Action and import `https://querystorm.vercel.app/openapi.json`. |
| Clients that only run local (stdio) servers | `npx -y mcp-remote https://querystorm.vercel.app/api/mcp` as the command. |

In the app, the **Use with AI** button at the top has these steps with copy buttons and one-click installs for Cursor and VS Code. Menu names change between versions; if one has moved, look for "MCP", "connectors" or "tools" in the client's settings.

### Tools

| Tool | What it does |
|---|---|
| `simulate_design(design)` | Simulates one design and returns the report: numbers, resilience, pros, cons, flowchart and live link. |
| `compare_designs(designs)` | Simulates 2 to 4 designs and returns a comparison table and the trade-offs between them. |
| `design_language()` | The syntax of Querystorm text, the components, settings and regions. |
| `example_designs()` | Working designs to start from. |

## No MCP? Use the HTTP API or a link

Any assistant that can fetch a URL can call the API:

```bash
# A ready-to-show Markdown report
curl "https://querystorm.vercel.app/api/simulate?format=markdown&d=users+->+lb+->+api+->+redis+[reads]+->+postgres;api+->+postgres+[writes]"

# JSON, with the design in the body
curl -X POST https://querystorm.vercel.app/api/simulate \
  -H 'content-type: application/json' \
  -d '{"design": "users: client @nyc users=200k rpm=2\nusers -> lb -> api -> postgres"}'

# Compare two designs
curl -X POST https://querystorm.vercel.app/api/compare \
  -H 'content-type: application/json' \
  -d '{"designs": ["users -> lb -> api -> postgres", "users -> lb -> api -> redis [reads] -> postgres; api -> postgres [writes]"], "format": "markdown"}'
```

The OpenAPI description is at [`/openapi.json`](https://querystorm.vercel.app/openapi.json).

An assistant with no tools at all can still write a link. The design goes after `#d=`, URL-encoded, with lines joined by `;` and spaces written as `+`:

```
https://querystorm.vercel.app/#d=title:+Shop;users:+client+@nyc+users=200k+rpm=2;users+->+lb+->+api+->+redis+[reads]+->+postgres;api+->+postgres+[writes]
```

## Querystorm text in one minute

```
title: Photo sharing
users: client "People scrolling" @nyc users=400k rpm=2 reads=95% kb=300 pattern=daily
api: app "Feed API" autoscale=4..40 size=M
redis: cache hit=90%
db: postgres size=XL multiaz replicas=1
users -> cdn -> lb -> api
api -> redis [reads] -> db
api -> db [writes]
```

- One component per line: `id: kind "Label" @region key=value flag`. Label, region and settings are optional.
- Connections: `a -> b -> c`. Common names such as `lb`, `redis`, `postgres`, `kafka`, `s3`, `cdn` and `users` work without a component line.
- Options in brackets apply to the hop just before them: `[reads]`, `[writes]`, `[all]`, `[retries=2]`, `[breaker]`, `[weight=3]`.
- `region: eu-west-1` sets the default region and `provider: gcp` switches product names.

The full reference, every component and region, and more examples are in [`/llms-full.txt`](https://querystorm.vercel.app/llms-full.txt).

Inside the app, *File → Copy as text for AI* turns any board into this text, *Copy as flowchart* gives a Mermaid diagram with live numbers, and *Open design text* loads text an assistant wrote.

## What a good answer looks like

When a user asks an assistant to design or review a system, the assistant should:

1. write the design as Querystorm text, with the user's numbers (or stated assumptions);
2. call `simulate_design`, or `compare_designs` when there are real alternatives (cache or replicas, one region or two, queue or direct calls);
3. show the live link and the Mermaid flowchart;
4. summarise the pros and cons and the verdict in its own words, and say which change would fix the biggest con.

The numbers are a teaching model (distance-based network time, queueing, list-price costs), not a benchmark of a real deployment. [ARCHITECTURE.md](ARCHITECTURE.md) and [NUMBERS.md](NUMBERS.md) explain where they come from.

## Listing the server in MCP directories

`server.json` in the repository root describes the remote server for the [official MCP Registry](https://registry.modelcontextprotocol.io). To publish it (maintainers only):

```bash
# install the publisher CLI (see the registry's docs for other platforms)
brew install mcp-publisher
mcp-publisher login github
mcp-publisher publish
```

The same URL can be submitted to community directories such as Smithery, mcp.so, Glama and PulseMCP.
