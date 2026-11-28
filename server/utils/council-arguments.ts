import database from "./database";

export type ArgumentKind = "proposal" | "objection" | "revision" | "clarification";
export interface CouncilArgument {
  id: string;
  sessionId: string;
  agentId: string;
  kind: ArgumentKind;
  text: string;
  targetId: string | null;
  evidence: string | null;
  createdAt: string;
}

database.exec(`
  CREATE TABLE IF NOT EXISTS council_arguments (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    agent_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('proposal','objection','revision','clarification')),
    text TEXT NOT NULL,
    target_id TEXT,
    evidence TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_council_arguments_session
  ON council_arguments(session_id, created_at);
`);

export function listCouncilArguments(sessionId: string, limit = 40): CouncilArgument[] {
  const rows = database.prepare(`
    SELECT id, session_id as sessionId, agent_id as agentId, kind, text,
           target_id as targetId, evidence, created_at as createdAt
    FROM council_arguments WHERE session_id = ?
    ORDER BY created_at DESC, rowid DESC LIMIT ?
  `).all(sessionId, Math.max(1, Math.min(limit, 100))) as CouncilArgument[];
  return rows.reverse();
}

export function recordCouncilArgument(input: Omit<CouncilArgument, "id" | "createdAt">): CouncilArgument {
  const item: CouncilArgument = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  database.prepare(`
    INSERT INTO council_arguments (id,session_id,agent_id,kind,text,target_id,evidence,created_at)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(item.id,item.sessionId,item.agentId,item.kind,item.text,item.targetId,item.evidence,item.createdAt);
  return item;
}
