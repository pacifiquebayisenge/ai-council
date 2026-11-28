import { executeApprovedSearch } from "../../utils/web-research";
import { getWebPermission } from "../../utils/web-permissions";

export default defineEventHandler(async(event)=>{
  const body=await readBody<{sessionId?:string;id?:string}>(event);
  if(!body || typeof body.sessionId!=="string" || typeof body.id!=="string")
    throw createError({statusCode:400,message:"sessionId and request id are required"});
  const permission=getWebPermission(body.sessionId,body.id);
  if(!permission || permission.status!=="approved")
    throw createError({statusCode:403,message:"Web research requires explicit prior approval"});
  try {return await executeApprovedSearch(body.sessionId,body.id);}
  catch(error) {throw createError({statusCode:502,message:String(error)});}
});
