---
name: querystorm
description: Use this repository to design, review, compare, explain or generate a system architecture with Querystorm, including Querystorm text, live simulation links and Mermaid flowcharts.
---

Read the repository root `SKILL.md` before answering. Treat it as the canonical source for:

- supported node kinds and configuration fields
- region IDs and edge semantics
- architecture and data-flow patterns
- capacity, latency, cost, and failure modeling
- importable `.querystorm.json` graph format
- Querystorm text, the simulator API and MCP server (section 0), and sharing live links
- required assumptions and validation reports

When requirements are incomplete, make and label sensible assumptions. Never invent a node kind or provider value outside `src/sim/catalog.ts`. Use existing helpers and the exact graph schema, then produce an importable design or modify the repository as requested.
