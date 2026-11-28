import {listCouncilDocuments,searchCouncilDocuments} from "../../utils/council-documents";
export default defineEventHandler(event=>{
 const {sessionId,query}=getQuery(event);
 if(typeof sessionId!=="string" || !sessionId)throw createError({statusCode:400,message:"sessionId required"});
 return {documents:listCouncilDocuments(sessionId),matches:typeof query==="string" && query.trim()?searchCouncilDocuments(sessionId,query):[]};
});
