import database from "../../utils/database";
import { listCouncilArguments } from "../../utils/council-arguments";

export default defineEventHandler((event) => {
  const sessionId = getQuery(event).sessionId;
  if (typeof sessionId !== "string" || !sessionId.trim()) {
    throw createError({statusCode:400,message:"sessionId is required"});
  }
  if (!database.prepare("SELECT id FROM sessions WHERE id = ?").get(sessionId)) {
    throw createError({statusCode:404,message:"Session not found"});
  }
  return {sessionId,arguments:listCouncilArguments(sessionId)};
});
