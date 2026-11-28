import database from "./database";

export type WebPermissionStatus = "pending" | "approved" | "denied";
export interface WebPermission {
  id: string;
  sessionId: string;
  agentId: string;
  query: string;
  status: WebPermissionStatus;
  createdAt: string;
  decidedAt: string | null;
}

database.exec(`
 CREATE TABLE IF NOT EXISTS council_web_permissions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  query TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','denied')),
  created_at TEXT NOT NULL,
  decided_at TEXT
 );
 CREATE INDEX IF NOT EXISTS idx_web_permissions_session ON council_web_permissions(session_id,created_at);
 CREATE TABLE IF NOT EXISTS council_web_sources (
  id TEXT PRIMARY KEY,
  permission_id TEXT NOT NULL REFERENCES council_web_permissions(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  accessed_at TEXT NOT NULL,
  excerpt TEXT NOT NULL
 );
`);

export function requestWebPermission(sessionId:string,agentId:string,query:string):WebPermission {
  const request:WebPermission = {
    id:crypto.randomUUID(),sessionId,agentId,query:query.slice(0,400),
    status:"pending",createdAt:new Date().toISOString(),decidedAt:null,
  };
  database.prepare("INSERT INTO council_web_permissions (id,session_id,agent_id,query,status,created_at) VALUES (?,?,?,?,?,?)")
    .run(request.id,request.sessionId,request.agentId,request.query,request.status,request.createdAt);
  return request;
}

export function listWebPermissions(sessionId:string):WebPermission[] {
  return database.prepare(`SELECT id,session_id AS sessionId,agent_id AS agentId,query,status,
    created_at AS createdAt,decided_at AS decidedAt FROM council_web_permissions
    WHERE session_id=? ORDER BY created_at DESC LIMIT 100`).all(sessionId) as WebPermission[];
}

export function decideWebPermission(sessionId:string,id:string,approve:boolean):boolean {
  const result = database.prepare(`UPDATE council_web_permissions SET status=?,decided_at=?
    WHERE id=? AND session_id=? AND status='pending'`)
    .run(approve?"approved":"denied",new Date().toISOString(),id,sessionId);
  return result.changes===1;
}
