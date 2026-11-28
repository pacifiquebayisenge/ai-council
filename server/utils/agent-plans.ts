import database from "./database";
database.exec(`
 CREATE TABLE IF NOT EXISTS council_agent_steps (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  step_number INTEGER NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS idx_agent_steps_session ON council_agent_steps(session_id,created_at);
`);
export function recordAgentStep(sessionId:string,agentId:string,stepNumber:number,action:string,reason:string) {
 const entry={id:crypto.randomUUID(),sessionId,agentId,stepNumber,action,reason:reason.slice(0,500),createdAt:new Date().toISOString()};
 database.prepare(`INSERT INTO council_agent_steps(id,session_id,agent_id,step_number,action,reason,created_at)
 VALUES(?,?,?,?,?,?,?)`).run(entry.id,sessionId,agentId,stepNumber,action,entry.reason,entry.createdAt);
 return entry;
}
export function listAgentSteps(sessionId:string) {
 return database.prepare(`SELECT id,agent_id AS agentId,step_number AS stepNumber,action,reason,
 created_at AS createdAt FROM council_agent_steps WHERE session_id=?
 ORDER BY created_at DESC LIMIT 100`).all(sessionId);
}
