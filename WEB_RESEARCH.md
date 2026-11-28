# Web research: permission first

Web research is **disabled by default**. Ollama remains local, but SearXNG and approved public websites require an internet connection.

## Free setup — no API key or credit card

Install Docker Desktop or Docker Engine, then from the project directory:

```bash
docker compose -f docker-compose.searxng.yml up -d
```

SearXNG runs at http://127.0.0.1:8080 and is bound to the local machine only.
The bundled `searxng/settings.yml` enables JSON responses. Change the example
`server.secret_key` to a random value before using the service beyond local testing.

Optional `.env` setting:

```dotenv
SEARXNG_URL=http://127.0.0.1:8080
```

No Brave Search account, payment card or paid search API is needed. SearXNG
queries external search engines over the internet, so research is not offline.
Some upstream search engines may throttle or block automated queries.

Restart `pnpm dev` after starting SearXNG.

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
