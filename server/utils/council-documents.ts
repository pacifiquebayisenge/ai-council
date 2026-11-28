import database from "./database";

database.exec(`
CREATE TABLE IF NOT EXISTS council_documents (
 id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
 title TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS council_document_fts USING fts5(
 title, content, content='council_documents', content_rowid='rowid'
);
CREATE TRIGGER IF NOT EXISTS council_documents_ai AFTER INSERT ON council_documents BEGIN
 INSERT INTO council_document_fts(rowid,title,content) VALUES(new.rowid,new.title,new.content);
END;
CREATE TRIGGER IF NOT EXISTS council_documents_ad AFTER DELETE ON council_documents BEGIN
 INSERT INTO council_document_fts(council_document_fts,rowid,title,content) VALUES('delete',old.rowid,old.title,old.content);
END;
`);

export function addCouncilDocument(sessionId:string,title:string,content:string) {
  const id=crypto.randomUUID();
  database.prepare("INSERT INTO council_documents(id,session_id,title,content,created_at) VALUES(?,?,?,?,?)")
    .run(id,sessionId,title.slice(0,150),content.slice(0,150_000),new Date().toISOString());
  return {id,title};
}
export function searchCouncilDocuments(sessionId:string,query:string,limit=5) {
  const words=query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.slice(0,8) ?? [];
  if(!words.length)return [];
  const expression=words.map(word=>'"'+word.replace(/"/g,'')+'"').join(" OR ");
  return database.prepare(`SELECT d.id,d.title,substr(d.content,1,1600) AS excerpt,
    bm25(council_document_fts) AS score FROM council_document_fts
    JOIN council_documents d ON d.rowid=council_document_fts.rowid
    WHERE council_document_fts MATCH ? AND d.session_id=?
    ORDER BY score LIMIT ?`).all(expression,sessionId,Math.min(10,limit));
}
export function listCouncilDocuments(sessionId:string) {
  return database.prepare("SELECT id,title,created_at AS createdAt FROM council_documents WHERE session_id=? ORDER BY created_at DESC LIMIT 100").all(sessionId);
}
