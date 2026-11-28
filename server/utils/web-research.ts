import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { getWebPermission, saveWebSource, type WebSource } from "./web-permissions";

function safeHost(hostname:string):boolean {
  const h=hostname.toLowerCase().replace(/\.$/,"");
  return h!=="localhost" && !h.endsWith(".localhost") && !h.endsWith(".local") &&
    !h.endsWith(".internal") && !h.endsWith(".test") && !h.endsWith(".invalid") &&
    !h.endsWith(".home.arpa") && !isIP(h);
}
function publicIp(ip:string):boolean {
  if(isIP(ip)===4) {
    const [a,b,c]=ip.split(".").map(Number);
    return !(a===0 || a===10 || a===127 || a>=224 ||
      (a===169&&b===254) || (a===172&&b>=16&&b<=31) ||
      (a===192&&b===168) || (a===100&&b>=64&&b<=127) ||
      (a===192&&b===0&&c===0) || (a===192&&b===0&&c===2) ||
      (a===198&&b===51&&c===100) || (a===203&&b===0&&c===113) ||
      (a===198&&(b===18||b===19)));
  }
  if(isIP(ip)===6) {
    const v=ip.toLowerCase();
    return !(v==="::" || v==="::1" || v.startsWith("fc") || v.startsWith("fd") ||
      /^fe[89ab]/.test(v) || v.startsWith("2001:db8") || v.startsWith("::ffff:"));
  }
  return false;
}
async function assertPublicUrl(value:string):Promise<URL> {
  const url=new URL(value);
  if(url.protocol!=="https:" || url.username || url.password || url.port && url.port!=="443" || !safeHost(url.hostname))
    throw new Error("Unsafe website URL");
  const addresses=await lookup(url.hostname,{all:true});
  if(!addresses.length || addresses.some(a=>!publicIp(a.address))) throw new Error("Website resolves to a non-public address");
  return url;
}
function decodeHtml(value:string):string {
  return value.replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<")
    .replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;/gi,"'")
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Math.min(Number(n),0x10ffff)));
}
async function readPublicPage(rawUrl:string):Promise<{title:string;excerpt:string;url:string}> {
  const url=await assertPublicUrl(rawUrl);
  // Redirects are disabled: never follow a redirect to a local network resource.
  const response=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(9000),
    headers:{"Accept":"text/html","User-Agent":"AICouncilResearch/1.0"}});
  if(!response.ok) throw new Error("Website returned HTTP "+response.status);
  const type=response.headers.get("content-type") ?? "";
  if(!type.includes("text/html")) throw new Error("Unsupported page format");
  const size=Number(response.headers.get("content-length") || 0);
  if(size>1_000_000) throw new Error("Page too large");
  const reader=response.body?.getReader();
  if(!reader) throw new Error("Empty page");
  let bytes=0; const chunks:Uint8Array[]=[];
  try {
    while(true) {
      const {done,value}=await reader.read();if(done)break;
      bytes+=value.byteLength;
      if(bytes>1_000_000) throw new Error("Page too large");
      chunks.push(value);
    }
  } finally {await reader.cancel().catch(()=>{});}
  const html=new TextDecoder().decode(Buffer.concat(chunks.map(chunk=>Buffer.from(chunk))));
  const title=decodeHtml((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? url.hostname).trim()).slice(0,300);
  const excerpt=decodeHtml(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
    .replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()).slice(0,2400);
  return {title,excerpt,url:url.toString()};
}
export async function executeApprovedSearch(sessionId:string,id:string):Promise<{sources:WebSource[];errors:string[]}> {
  const permission=getWebPermission(sessionId,id);
  if(!permission || permission.status!=="approved") throw new Error("Explicit approval required");
  // SearXNG is a self-hosted, free metasearch engine. Bind it to loopback only.
  const base=process.env.SEARXNG_URL || "http://127.0.0.1:8080";
  const endpoint=new URL("/search",base);
  if(!["127.0.0.1","localhost","::1"].includes(endpoint.hostname) ||
     !["http:","https:"].includes(endpoint.protocol))
    throw new Error("SEARXNG_URL must point to a local loopback instance");
  endpoint.searchParams.set("q",permission.query);
  endpoint.searchParams.set("format","json");
  const response=await fetch(endpoint,{signal:AbortSignal.timeout(12000),
    headers:{"Accept":"application/json"}});
  if(!response.ok) throw new Error("Local SearXNG HTTP "+response.status+
    " (enable JSON format in SearXNG settings.yml)");
  const data=await response.json() as {results?:Array<{url:string;title:string}>};
  const results=data.results?.slice(0,5) ?? [];
  const sources:WebSource[]=[];const errors:string[]=[];
  for(const result of results) {
    try {
      const page=await readPublicPage(result.url);
      // Recheck approval before each persisted result.
      if(getWebPermission(sessionId,id)?.status!=="approved") throw new Error("Permission revoked");
      sources.push(saveWebSource(id,page));
    } catch(error) {errors.push(result.url+": "+String(error));}
  }
  return {sources,errors};
}
