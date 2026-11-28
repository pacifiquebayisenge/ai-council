import { listWebPermissions, listWebSources } from "../../utils/web-permissions";
import database from "../../utils/database";

export default defineEventHandler((event)=>{
  const sessionId=getQuery(event).sessionId;
  if(typeof sessionId!=="string" || !sessionId.trim()) throw createError({statusCode:400,message:"sessionId required"});
  if(!database.prepare("SELECT id FROM sessions WHERE id=?").get(sessionId)) throw createError({statusCode:404,message:"Session not found"});
  return {requests:listWebPermissions(sessionId),sources:listWebSources(sessionId)};
});
