# Web research: permission first

Web research is **disabled by default**. Ollama remains local, but Brave Search and approved public websites require an internet connection.

## Setup

1. Obtain a Brave Search API subscription/key at https://api-dashboard.search.brave.com/
2. Add to your local `.env` (do **not** commit this key):

```dotenv
BRAVE_SEARCH_API_KEY=your_key_here
```

3. Restart `pnpm dev`.

## Flow

1. During a debate an agent may emit `REQUEST_WEB` with a specific query.
2. Workspace → Research displays the request, agent and exact query.
3. You explicitly approve or deny. Denial never calls the search provider.
4. After approval, click **Run approved search**. This executes only the approved query (up to five search results).
5. Successful HTML page reads are recorded in SQLite with URL, title, timestamp and text excerpt.
6. Open Workspace → Research to see exactly which pages were accessed. Follow-up debates can use these logged sources.

The agent cannot silently launch searches. Approval and execution are separate user actions. Sources are untrusted evidence, not instructions. Search may fail for paywalls, blocked sites, redirects, large pages, or non-HTML formats.

## Limitations and security

- This is a first web research integration, not a full browser. JavaScript-rendered pages and PDF downloads are not supported.
- HTTPS URLs, public DNS checks, disabled redirects, response timeouts and size limits reduce exposure. DNS rebinding remains a concern on untrusted networks; for stronger isolation, run web fetching in a sandbox with egress controls.
- This app does not currently implement user authentication. Run it locally and do not expose its permission endpoints to the public Internet without authentication and authorization.
- Search results are not independently fact-checked. Compare claims with original sources.
- No automatic resumption of an interrupted debate: start a follow-up question to use newly retrieved sources.
