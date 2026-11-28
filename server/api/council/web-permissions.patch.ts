import { decideWebPermission } from "../../utils/web-permissions";

export default defineEventHandler(async(event)=>{
  const body=await readBody<{sessionId?:string;id?:string;approve?:boolean}>(event);
  if(!body || typeof body.sessionId!=="string" || typeof body.id!=="string" || typeof body.approve!=="boolean")
    throw createError({statusCode:400,message:"sessionId, id and approve are required"});
  if(!decideWebPermission(body.sessionId,body.id,body.approve))
    throw createError({statusCode:409,message:"Request not found or already decided"});
  return {status:body.approve?"approved":"denied"};
});
