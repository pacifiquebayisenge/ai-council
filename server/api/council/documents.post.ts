import {addCouncilDocument} from "../../utils/council-documents";
import database from "../../utils/database";
export default defineEventHandler(async event=>{
 const body=await readBody<{sessionId?:string;title?:string;content?:string}>(event);
 if(!body || typeof body.sessionId!=="string" || typeof body.title!=="string" || typeof body.content!=="string" ||
 !body.title.trim() || !body.content.trim() || body.content.length>150000)
 throw createError({statusCode:400,message:"Valid sessionId, title and text content required (max 150000 chars)"});
 if(!database.prepare("SELECT id FROM sessions WHERE id=?").get(body.sessionId))
 throw createError({statusCode:404,message:"Session not found"});
 return addCouncilDocument(body.sessionId,body.title.trim(),body.content.trim());
});
