<script setup lang="ts">
import { chairman, councilMembers, councilParticipants, guestMember } from "#shared/council";

interface ChatMessage {
  id: string;
  name: string;
  councillorId: string;
  kind: "opening" | "reply" | "chairman" | "user";
  message: string;
  replyTo: string[];
  recommendation?: string;
  followUpQuestion?: string;
  position?: "defend" | "revise" | "clarify" | "challenge";
}

interface Conclusion {
  reasoning: string;
  consensus: string[];
  disagreements: string[];
  nextSteps: string[];
  importantCaution: string;
}

const transcript = ref<ChatMessage[]>([]);
const conclusions = ref<Record<string, Conclusion>>({});
const draft = ref("");
const sessionId = ref<string>();
const mode = ref<"quick" | "deep">("deep");
const selectedIds = ref(councilMembers.map(({ id }) => id));
const running = ref(false);
const sending = ref(false);
const accepting = ref(false);
const activityLabels = {
  waiting: "Listening",
  reading: "Reading",
  thinking: "Thinking",
  typing: "Writing",
  speaking: "Speaking",
  done: "Listening",
  error: "No response",
};
type Activity = keyof typeof activityLabels;
const activity = ref<Record<string, Activity>>({});
const models = ref<string[]>([]);
const guestModel = ref("");
const modelStatus = ref("");
const workspaceOpen = ref(false);
const workspaceTab = ref<"ideas" | "memory" | "models" | "research" | "voice">("ideas");
const rememberedFacts = ref<{key:string;value:string;evidence:string}[]>([]);
const memoryDrafts = ref<Record<string,string>>({});
const agentModels = ref<Record<string,string>>({});
const workspaceError = ref("");
interface LedgerEntry {
  id: string;
  agentId: string;
  kind: "proposal" | "objection" | "revision" | "clarification";
  text: string;
  evidence: string | null;
}
const argumentLedger = ref<LedgerEntry[]>([]);
const latestToolResult = ref("");
interface WebRequest {
  id:string; sessionId:string; agentId:string; query:string;
  status:"pending"|"approved"|"denied"; createdAt:string;
}
const webRequests = ref<WebRequest[]>([]);
interface WebSource {id:string;permissionId:string;url:string;title:string;accessedAt:string;excerpt:string}
const webSources = ref<WebSource[]>([]);
const researchBusy = ref<string|null>(null);
const researchStatus = ref("");
const documentTitle = ref("");
const documentContent = ref("");
const localDocuments = ref<{id:string;title:string;createdAt:string}[]>([]);
async function refreshDocuments() {
 if(!sessionId.value)return;
 try {
  const result=await $fetch<{documents:typeof localDocuments.value}>("/api/council/documents",{query:{sessionId:sessionId.value}});
  localDocuments.value=result.documents;
 }catch(error){workspaceError.value=String(error);}
}
async function addDocument() {
 if(!sessionId.value || !documentTitle.value.trim() || !documentContent.value.trim())return;
 try {
  await $fetch("/api/council/documents",{method:"POST",body:{
   sessionId:sessionId.value,title:documentTitle.value,content:documentContent.value
  }});
  documentTitle.value="";documentContent.value="";
  await refreshDocuments();
 }catch(error){workspaceError.value=String(error);}
}

async function executeWebRequest(item:WebRequest) {
  researchBusy.value=item.id;
  try {
    await $fetch("/api/council/web-research",{method:"POST",body:{sessionId:item.sessionId,id:item.id}});
    await refreshWebRequests();
  } catch(error) {workspaceError.value=String(error);}
  finally {researchBusy.value=null;}
}
async function refreshWebRequests() {
  if (!sessionId.value) return;
  try {
    const response = await $fetch<{requests:WebRequest[];sources:WebSource[]}>("/api/council/web-permissions",{query:{sessionId:sessionId.value}});
    webRequests.value = response.requests;
    webSources.value = response.sources;
  } catch(error) {workspaceError.value=String(error);}
}
async function decideWebRequest(item:WebRequest,approve:boolean) {
  try {
    await $fetch("/api/council/web-permissions",{method:"PATCH",body:{sessionId:item.sessionId,id:item.id,approve}});
    await refreshWebRequests();
  } catch(error) {workspaceError.value=String(error);}
}

const agentSteps = ref<Record<string,string>>({});
async function refreshArguments() {
  if (!sessionId.value) return;
  try {
    const response = await $fetch<{arguments:LedgerEntry[]}>("/api/council/arguments",{query:{sessionId:sessionId.value}});
    argumentLedger.value = response.arguments;
  } catch(e) { workspaceError.value = String(e); }
}

const health = ref("");
async function checkHealth() {
  try {
    const result = await $fetch<{ollama:string;sqlite:string;requiredModel:string;requiredModelInstalled:boolean;detail:string}>("/api/council/health");
    health.value = "Ollama: "+result.ollama+" · SQLite: "+result.sqlite+" · Required model ("+result.requiredModel+"): "+(result.requiredModelInstalled?"installed":"missing")+(result.detail?" · "+result.detail:"");
  } catch(e) {health.value = "Diagnostic unavailable: "+String(e);}
}
const calcA = ref(0);
const calcB = ref(0);
const calcOperation = ref("add");
const calcResult = ref<number|null>(null);
async function calculate() {
  try {
    const answer = await $fetch<{result:number}>("/api/council/calculate",{method:"POST",body:{a:calcA.value,b:calcB.value,operation:calcOperation.value}});
    calcResult.value = answer.result; workspaceError.value = "";
  } catch(e) {workspaceError.value = String(e);}
}

async function refreshMemory() {
  if (!sessionId.value) return;
  try {
    const data = await $fetch<{context:{facts:typeof rememberedFacts.value}|null}>("/api/council/context",{query:{sessionId:sessionId.value}});
    rememberedFacts.value = data.context?.facts ?? [];
    memoryDrafts.value = Object.fromEntries(rememberedFacts.value.map(f=>[f.key,f.value]));
    workspaceError.value = "";
  } catch(e) { workspaceError.value = String(e); }
}
async function mutateMemory(method:"PATCH"|"DELETE",key:string) {
  try {
    await $fetch("/api/council/context",{method,body:{sessionId:sessionId.value,key,value:memoryDrafts.value[key]}});
    await refreshMemory();
  } catch(e) { workspaceError.value = String(e); }
}
function openWorkspace(tab:typeof workspaceTab.value) {
  workspaceTab.value = tab; workspaceOpen.value = true;
  if(tab === "memory") void refreshMemory();
  if(tab === "ideas") void refreshArguments();
  if(tab === "models") void refreshModels();
  if(tab === "research") {void refreshWebRequests();void refreshDocuments();}
}

const guestModels = computed(() => models.value);
const participants = computed(() => [
  { id: "user", name: "You", role: "Participant" },
  ...councilMembers.filter(({ id }) => selectedIds.value.includes(id)),
  ...(selectedIds.value.includes(guestMember.id) ? [{ ...guestMember, model: guestModel.value }] : []),
  chairman,
]);
const errorMessage = ref("");
const chat = ref<HTMLElement>();
const composer = ref<HTMLTextAreaElement>();
const profile = ref<Record<string, string>>({
  country: "Belgium",
  riskProfile: "Moderate",
  timeHorizon: "Long term",
});

const names = new Map(councilParticipants.map(({ id, name }) => [id, name]));
const placeholder = computed(() => {
  if (running.value && accepting.value) return "Join the discussion…";
  if (sessionId.value) return "Ask a follow-up question…";
  return "What would you like to ask the council?";
});

onMounted(() => {
  void refreshModels();
  try {
    const saved = localStorage.getItem("ai-council-profile");
    if (saved) profile.value = { ...profile.value, ...JSON.parse(saved) };
  } catch {
    // A stored profile is optional.
  }
});

async function refreshModels() {
  try {
    models.value = (await $fetch("/api/council/models")).models;
    modelStatus.value = "";
  } catch {
    modelStatus.value = "Ollama is unavailable.";
  }
}

function newConversation() {
  sessionId.value = undefined;
  rememberedFacts.value = [];
  argumentLedger.value = [];
  webRequests.value = [];
  webSources.value = [];
  researchStatus.value = "";
  latestToolResult.value = "";
  agentSteps.value = {};
  transcript.value = [];
  conclusions.value = {};
  draft.value = "";
  errorMessage.value = "";
  activity.value = {};
  composer.value?.focus();
}

function toggleParticipant(id: string) {
  if (selectedIds.value.includes(id)) {
    if (selectedIds.value.length > 1) {
      selectedIds.value = selectedIds.value.filter((selected) => selected !== id);
    }
  } else {
    selectedIds.value.push(id);
    if (id !== guestMember.id && !guestModels.value.includes(guestModel.value)) {
      guestModel.value = "";
      selectedIds.value = selectedIds.value.filter((selected) => selected !== guestMember.id);
    }
  }
}

function updateGuest() {
  const included = selectedIds.value.includes(guestMember.id);
  if (Boolean(guestModel.value) !== included) toggleParticipant(guestMember.id);
}

function append(entry: ChatMessage) {
  const log = chat.value;
  const nearBottom = !log || log.scrollHeight - log.clientHeight - log.scrollTop < 100;
  transcript.value.push(entry);
  if (nearBottom || entry.kind === "user") {
    void nextTick(() => {
      if (log) log.scrollTop = log.scrollHeight;
    });
  }
}

function handleEvent({ type, payload }: { type: string; payload: any }) {
  switch (type) {
    case "session":
      sessionId.value = payload.sessionId;
      accepting.value = true;
      append({
        id: payload.questionId,
        name: "You",
        councillorId: "user",
        message: payload.question,
        kind: "user",
        replyTo: [],
      });
      break;
    case "argument_recorded":
      if (!argumentLedger.value.some(item => item.id === payload.id)) argumentLedger.value.push(payload as LedgerEntry);
      break;
    case "web_permission_requested":
      webRequests.value.unshift(payload as WebRequest);
      workspaceTab.value = "research";
      workspaceOpen.value = true;
      break;
    case "research_status":
      researchStatus.value = payload.status === "awaiting_approval"
        ? "Waiting for your permission before the debate starts."
        : payload.status === "searching" ? "Searching approved websites…"
        : payload.status === "complete" ? "Research completed: " + payload.sourceCount + " pages retrieved."
        : payload.status === "error" ? "Web research failed: " + payload.error
        : payload.status === "no_sources" ? "No web pages retrieved. The council stopped rather than inventing benchmarks. Check SearXNG and retry." 
        : payload.status === "denied" ? "Web research denied. Continuing without internet."
        : "Research approval timed out. Continuing without internet.";
      if(payload.status === "complete") void refreshWebRequests();
      break;
    case "agent_step":
      agentSteps.value[payload.id] = payload.action === "TOOL"
        ? "Using a tool" : payload.action === "WAIT"
          ? "Listening" : payload.action === "DONE"
            ? "Finished" : "Preparing a response";
      break;
    case "agent_tool_result":
      latestToolResult.value = (names.get(payload.id) ?? payload.id) + " used " + payload.tool + ": " + JSON.stringify(payload.result);
      break;
    case "member_status":
    case "debate_status":
    case "chairman_status":
      if (Object.hasOwn(activityLabels, payload.status)) {
        activity.value[type === "chairman_status" ? chairman.id : payload.id] = payload.status;
      }
      break;
    case "chat_message":
      append(payload);
      break;
    case "chairman_result": {
      if(workspaceOpen.value && workspaceTab.value === "memory") void refreshMemory();
      const conclusion = transcript.value.findLast(({ kind }) => kind === "chairman");
      if (conclusion) conclusions.value[conclusion.id] = payload;
      break;
    }
    case "interjections_closed":
      accepting.value = false;
      break;
    case "member_error":
      errorMessage.value = `${payload.id} (${payload.phase}): ${payload.message}`;
      break;
    case "chairman_error":
    case "fatal_error":
      errorMessage.value = payload.message;
      break;
  }
}

async function submit() {
  const text = draft.value.trim();
  if (!text || text.length > 4000 || sending.value || (running.value && !accepting.value)) return;
  draft.value = "";
  errorMessage.value = "";

  if (running.value) {
    sending.value = true;
    try {
      await $fetch("/api/council/interject", {
        method: "POST",
        body: { sessionId: sessionId.value, message: text },
      });
    } catch (error) {
      draft.value = [text, draft.value].filter(Boolean).join("\n");
      errorMessage.value = (error as { data?: { message?: string } }).data?.message
        || "Your message could not be sent.";
    } finally {
      sending.value = false;
    }
    return;
  }

  running.value = true;
  activity.value = {};
  let accepted = false;
  let finished = false;
  function consume(line: string) {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    accepted ||= event.type === "session";
    finished ||= event.type === "complete" || event.type === "fatal_error";
    handleEvent(event);
  }

  try {
    const response = await fetch("/api/council/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        sessionId: sessionId.value,
        mode: mode.value,
        selectedCouncillorIds: selectedIds.value,
        guestModel: guestModel.value,
        agentModels: agentModels.value,
        profile: profile.value,
      }),
    });
    if (!response.ok || !response.body) {
      const details = await response.json().catch(() => null);
      throw new Error(details?.message || "The council could not start.");
    }

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buffer + value).split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(consume);
    }
    consume(buffer);
    if (!finished) throw new Error("The council connection was interrupted.");
  } catch (error) {
    if (!accepted) draft.value = [text, draft.value].filter(Boolean).join("\n");
    errorMessage.value = error instanceof Error ? error.message : "Something went wrong.";
  } finally {
    running.value = false;
    accepting.value = false;
    for (const id of Object.keys(activity.value)) {
      if (activity.value[id] !== "error") activity.value[id] = "waiting";
    }
  }
}

function onEnter(event: KeyboardEvent) {
  if (event.isComposing || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  void submit();
}

// Render long AI responses as short, readable paragraphs without injecting HTML.
// Respect explicit line breaks; gently break up walls of prose when needed.
function readableParagraphs(value: string): string[] {
  const paragraphs = value.trim().split(/\n\s*\n|\n/).map((part) => part.trim()).filter(Boolean);
  return paragraphs.flatMap((paragraph) => {
    if (paragraph.length <= 360 || /^[-*•\d]+[.)]?\s/.test(paragraph)) return [paragraph];
    const sentences = paragraph.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g)?.map((sentence) => sentence.trim()).filter(Boolean);
    if (!sentences || sentences.length < 3) return [paragraph];
    const chunks: string[] = [];
    let chunk = "";
    for (const sentence of sentences) {
      if (chunk && chunk.length + sentence.length > 290) {
        chunks.push(chunk);
        chunk = "";
      }
      chunk += (chunk ? " " : "") + sentence;
    }
    if (chunk) chunks.push(chunk);
    return chunks;
  });
}

function addressee(entry: ChatMessage) {
  const id = entry.replyTo[0];
  return id === "user" ? "You" : id ? names.get(id) : undefined;
}
</script>

<template>
  <main class="council">
    <header class="bar">
      <div class="brand"><span aria-hidden="true">C</span> Conclave</div>
      <div class="actions">
        <details class="settings" @toggle="(event) => { if ((event.currentTarget as HTMLDetailsElement).open) refreshModels(); }">
          <summary>Settings</summary>
          <div class="settings-panel">
            <label>
              Debate length
              <select v-model="mode" :disabled="running">
                <option value="quick">Quick</option>
                <option value="deep">In-depth</option>
              </select>
            </label>
            <fieldset :disabled="running">
              <legend>Councillors</legend>
              <label v-for="member in councilMembers" :key="member.id" class="choice">
                <input
                  type="checkbox"
                  :checked="selectedIds.includes(member.id)"
                  :disabled="selectedIds.length === 1 && selectedIds.includes(member.id)"
                  @change="toggleParticipant(member.id)"
                />
                {{ member.name }}
              </label>
            </fieldset>
            <label class="guest-choice">
              Guest · Additional perspective
              <select
                v-model="guestModel"
                :disabled="running || !guestModels.length || (selectedIds.length === 1 && selectedIds.includes(guestMember.id))"
                @change="updateGuest"
              >
                <option value="">Not present</option>
                <option v-for="model in guestModels" :key="model" :value="model">{{ model }}</option>
              </select>
            </label>
            <small v-if="modelStatus">{{ modelStatus }}</small>
            <small v-else-if="!guestModels.length">A guest can join when an Ollama model is available.</small>
          </div>
        </details>
        <button class="quiet" type="button" @click="openWorkspace('ideas')">Workspace</button>
        <button class="quiet" type="button" :disabled="running || sending || !sessionId" @click="newConversation">
          New conversation
        </button>
      </div>
    </header>

    <section class="council-room" aria-label="Live council chamber">
      <div class="room-heading">
        <div><span class="room-eyebrow">THE OLYMPIAN COUNCIL</span><h2>Chamber of the gods</h2></div>
        <span class="room-live"><span class="live-dot" />{{ running ? 'Council in session' : 'Ready to convene' }}</span>
      </div>
      <div class="room-stage">
        <div class="room-ambient room-ambient-one" aria-hidden="true" />
        <div class="room-ambient room-ambient-two" aria-hidden="true" />
        <div class="room-avatars">
          <div v-for="person in participants.filter(p => p.id !== 'user')" :key="person.id"
            class="room-seat" :data-state="activity[person.id] || 'waiting'">
            <div class="room-avatar-wrap">
              <AgentAvatar :member="person.id" :state="activity[person.id] || (running ? 'waiting' : 'done')" />
              <span class="room-status-light" />
            </div>
            <strong>{{ person.name }}</strong>
            <span class="room-role">{{ person.role }}</span>
            <span class="room-activity">{{ running ? activityLabels[activity[person.id] || 'waiting'] : 'Present' }}</span>
          </div>
        </div>
        <div class="room-table" aria-hidden="true"><span class="table-orbit" /><span class="table-core">✦</span></div>
      </div>
    </section>

    <section v-if="workspaceOpen" class="workspace" aria-label="Council workspace">
      <header class="workspace-header"><strong>Council workspace</strong><button type="button" @click="workspaceOpen=false">Close</button></header>
      <nav class="workspace-tabs" aria-label="Workspace tabs">
        <button v-for="tab in (['ideas','memory','models','research','voice'] as const)" :key="tab" type="button" :aria-current="workspaceTab===tab ? 'page' : undefined" @click="openWorkspace(tab)">{{ tab }}</button>
      </nav>
      <div class="workspace-body" v-if="workspaceTab==='ideas'">
        <p>Saved argument ledger: proposals, objections, revisions and tool evidence.</p>
        <p v-for="(step, id) in agentSteps" :key="id" class="workspace-item">{{ names.get(String(id)) ?? id }} · {{ step }}</p>
        <p v-if="latestToolResult" role="status">{{ latestToolResult }}</p>
        <p v-if="!argumentLedger.length">No arguments recorded yet.</p>
        <div v-for="entry in argumentLedger" :key="entry.id" class="workspace-item">
          <strong>{{ names.get(entry.agentId) ?? entry.agentId }} · {{ entry.kind }}</strong>
          <p>{{ entry.text }}</p>
          <small v-if="entry.evidence">Tool evidence: {{ entry.evidence }}</small>
        </div>
      </div>
      <div class="workspace-body" v-else-if="workspaceTab==='memory'">
        <p>Verified local memory for this conversation. Correct or delete individual facts.</p>
        <p v-if="!sessionId">Start a conversation first.</p>
        <p v-else-if="!rememberedFacts.length">No verified facts saved yet.</p>
        <div v-for="fact in rememberedFacts" :key="fact.key" class="workspace-item">
          <strong>{{ fact.key }}</strong><small>{{ fact.evidence }}</small>
          <div class="workspace-edit"><input v-model="memoryDrafts[fact.key]" maxlength="300" :aria-label="'Edit '+fact.key" /><button type="button" @click="mutateMemory('PATCH',fact.key)">Save</button><button type="button" @click="mutateMemory('DELETE',fact.key)">Delete</button></div>
        </div>
      </div>
      <div class="workspace-body" v-else-if="workspaceTab==='models'">
        <p>Assign different installed Ollama models to councillors.</p>
        <label v-for="member in councilMembers" :key="member.id" class="workspace-model">{{ member.name }}
          <select v-model="agentModels[member.id]" :disabled="running">
            <option value="">Default ({{ member.model }})</option>
            <option v-for="model in models" :key="model" :value="model">{{ model }}</option>
          </select>
        </label>
        <p>{{ modelStatus }}</p>
      </div>
      <div class="workspace-body" v-else-if="workspaceTab==='research'">
        <p v-if="researchStatus" role="status">{{ researchStatus }}</p>
        <p>Internet access always requires your explicit permission. Approved requests are automatically searched using free local SearXNG. Every successfully read page is logged below.</p>
        <div v-for="request in webRequests" :key="request.id" class="workspace-item">
          <strong>{{ names.get(request.agentId) ?? request.agentId }} · {{ request.status }}</strong>
          <p>Search requested: {{ request.query }}</p>
          <small>Requested: {{ new Date(request.createdAt).toLocaleString() }}</small>
          <div v-if="request.status==='pending'" class="workspace-edit">
            <button type="button" @click="decideWebRequest(request,true)">Approve request</button>
            <button type="button" @click="decideWebRequest(request,false)">Deny</button>
          </div>
          <div v-else-if="request.status==='approved'">
            <button type="button" :disabled="researchBusy!==null" @click="executeWebRequest(request)">{{ researchBusy===request.id ? 'Searching…' : 'Run search again' }}</button>
            <p v-for="source in webSources.filter(item=>item.permissionId===request.id)" :key="source.id">
              <a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.title }}</a>
              <small> · {{ new Date(source.accessedAt).toLocaleString() }}</small>
              <span> — {{ source.excerpt.slice(0,300) }}</span>
            </p>
            <small v-if="!webSources.some(item=>item.permissionId===request.id)">No website has been visited for this request yet.</small>
          </div>
        </div>
        <p v-if="!webRequests.length">No web research requested yet.</p>
        <p><strong>Local documents</strong> — add text or Markdown for agents to consult offline.</p>
        <div class="workspace-edit">
          <input v-model="documentTitle" placeholder="Document title" aria-label="Document title"/>
          <textarea v-model="documentContent" rows="4" placeholder="Paste document text here" aria-label="Document content"></textarea>
          <button type="button" @click="addDocument">Add local document</button>
        </div>
        <p v-for="document in localDocuments" :key="document.id">📄 {{ document.title }}</p>
        <p>Local calculator:</p>
        <div class="workspace-edit">
          <input v-model.number="calcA" type="number" step="any" aria-label="First number"/>
          <select v-model="calcOperation" aria-label="Operation"><option value="add">+</option><option value="subtract">−</option><option value="multiply">×</option><option value="divide">÷</option><option value="percentage">% of</option></select>
          <input v-model.number="calcB" type="number" step="any" aria-label="Second number"/>
          <button type="button" @click="calculate">Calculate</button>
        </div>
        <p v-if="calcResult!==null" role="status">Result: {{ calcResult }}</p>
      </div>
      <div class="workspace-body" v-else><p>Local speech synthesis and lip synchronization are planned. Browser speech voices are not guaranteed to work offline.</p></div>
      <p v-if="workspaceError" class="error">{{ workspaceError }}</p>
    </section>
    <div ref="chat" class="timeline" role="log" aria-label="Council discussion">
      <div v-if="!transcript.length" class="welcome">
        <h1>What would you like to discuss?</h1>
        <p>Ask the council a question and join the debate whenever you like.</p>
      </div>

      <div v-else class="thread">
        <article v-for="entry in transcript" :key="entry.id" class="message" :class="entry.kind">
          <AgentAvatar :member="entry.councillorId" size="small" state="done" />
          <div class="content">
            <header class="byline">
              <strong>{{ entry.name }}</strong>
              <span v-if="entry.kind === 'chairman'">Conclusion</span>
              <span v-else-if="entry.kind === 'reply' && addressee(entry)">→ {{ addressee(entry) }}</span>
              <span v-if="entry.position === 'revise'" class="revision">Revised position</span>
            </header>
            <div class="message-body">
              <p v-for="(paragraph, index) in readableParagraphs(entry.message)" :key="index">{{ paragraph }}</p>
            </div>
            <p v-if="entry.followUpQuestion" class="follow-up">{{ entry.followUpQuestion }}</p>
            <p v-if="entry.recommendation && entry.recommendation !== entry.message" class="recommendation">{{ entry.recommendation }}</p>
            <details v-if="conclusions[entry.id]" class="reasoning">
              <summary>Reasoning and open questions</summary>
              <p v-if="conclusions[entry.id]?.reasoning">{{ conclusions[entry.id]?.reasoning }}</p>
              <template v-for="(label, key) in { consensus: 'Agreements', disagreements: 'Unresolved disagreements', nextSteps: 'Next steps' }" :key="key">
                <div v-if="conclusions[entry.id]?.[key]?.length">
                  <strong>{{ label }}</strong>
                  <ul>
                    <li v-for="(item, index) in conclusions[entry.id]?.[key]" :key="index">{{ item }}</li>
                  </ul>
                </div>
              </template>
              <p v-if="conclusions[entry.id]?.importantCaution">{{ conclusions[entry.id]?.importantCaution }}</p>
            </details>
          </div>
        </article>
      </div>
    </div>

    <footer class="composer-shell">
      <form class="composer" @submit.prevent="submit">
        <div v-if="running" class="activity" role="status">
          {{ accepting ? "You can join the discussion now." : sessionId ? "You can send a follow-up shortly." : "The council is gathering…" }}
        </div>
        <div class="input-row">
          <textarea
            ref="composer"
            v-model="draft"
            :placeholder="placeholder"
            aria-label="Message to the council"
            rows="2"
            maxlength="4000"
            @keydown.enter="onEnter"
          />
          <button
            type="submit"
            :disabled="!draft.trim() || sending || (running && !accepting)"
            :aria-label="sessionId ? 'Send message' : 'Start debate'"
          >
            {{ sending ? "…" : sessionId ? "Send" : "Start debate" }}
          </button>
        </div>
        <div v-if="errorMessage" class="connection-error" role="alert">
          <p class="error">{{ errorMessage }}</p>
          <button type="button" @click="checkHealth">Check local connection</button>
          <p v-if="health">{{ health }}</p>
        </div>
      </form>
    </footer>
  </main>
</template>

<style>
:root {
  font-family: "Avenir Next", "Segoe UI", system-ui, sans-serif;
  color: #252522;
  background: #faf9f6;
  color-scheme: light;
}

*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; }
button, textarea, select { font: inherit; }
button, summary, select { cursor: pointer; }
button:disabled { cursor: default; opacity: .45; }
:focus-visible { outline: 2px solid #436858; outline-offset: 3px; }

.council {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  height: 100vh;
  height: 100dvh;
}

.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 14px clamp(16px, 4vw, 48px);
  border-bottom: 1px solid #e7e4dd;
  background: #fffefa;
}

.brand, .actions { display: flex; align-items: center; gap: 12px; }
.brand { font-weight: 650; }
.brand span, .avatar {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 9px;
  background: #e6ede7;
  color: #365244;
  font-size: .85rem;
  font-weight: 700;
}

.actions { font-size: .85rem; }
.quiet {
  padding: 7px 11px;
  border: 1px solid #dedbd3;
  border-radius: 8px;
  background: transparent;
  color: inherit;
}

.settings { position: relative; }
.settings > summary { color: #585851; }
.settings-panel {
  position: absolute;
  z-index: 2;
  top: calc(100% + 12px);
  right: 0;
  width: min(230px, 75vw);
  padding: 16px;
  border: 1px solid #e7e4dd;
  border-radius: 12px;
  background: #fffefa;
  box-shadow: 0 8px 24px #25252212;
}
.settings-panel select { display: block; margin-top: 6px; width: 100%; }
.settings-panel fieldset { margin: 14px 0; padding: 0; border: 0; }
.settings-panel legend { margin-bottom: 6px; }
.choice { display: flex; align-items: center; gap: .5rem; margin: 4px 0; }
.settings-panel small { display: block; margin-top: 6px; color: #5e5d55; }

.presence {
  min-width: 0;
  padding: 12px clamp(16px, 4vw, 48px);
  border-bottom: 1px solid #e7e4dd;
  background: #faf9f6;
}
.presence h2 { margin: 0 0 8px; font-size: .81rem; font-weight: 650; }
.participants {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  list-style: none;
  margin: 0;
  padding: 0 0 3px;
}
.participant {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid #e7e4dd;
  border-radius: 11px;
  background: #fffefa;
  transition: background 160ms, border-color 160ms;
  min-height: 78px;
}
.participant strong, .participant-role, .participant-state { display: block; }
.participant strong { font-size: .85rem; }
.participant-role, .participant-state { color: #5e5d55; font-size: .72rem; }
.participant-state { margin-top: 3px; }
.avatar[data-member="vera"] { background: #f4e6e4; color: #784b47; }
.participant:is([data-state="reading"], [data-state="thinking"], [data-state="typing"]) {
  background: #eff4ed;
  border-color: #abc1ad;
}
.participant[data-state="reading"] .avatar { animation: read-nod 950ms ease-in-out infinite; }
.participant[data-state="typing"] .state-indicator { display: inline-flex; gap: 2px; }
.state-indicator { display: none; }
.state-indicator i { width: 4px; height: 4px; background: #365244; border-radius: 50%; animation: typing-dot .9s ease-in-out infinite; }
.state-indicator i:nth-child(2) { animation-delay: .14s; }
.state-indicator i:nth-child(3) { animation-delay: .28s; }
.participant[data-state="thinking"] .avatar { animation: thinking-pulse 1.4s ease-in-out infinite; }
.participant[data-state="error"] .participant-state { color: #982b2b; }
@keyframes read-nod { 50% { transform: rotate(-9deg); } }
@keyframes thinking-pulse { 50% { box-shadow: 0 0 0 4px #c9dace; } }
@keyframes typing-dot { 50% { transform: translateY(-3px); } }
@keyframes enter-message { from { opacity: .45; transform: translateY(5px); } }
@media (prefers-reduced-motion: reduce) {
  .participant, .participant .avatar, .state-indicator i, .message { animation: none !important; transition: none; }
}

.timeline { overflow-y: auto; padding: 18px 16px; }
.welcome {
  display: grid;
  align-content: center;
  min-height: 100%;
  text-align: center;
}
.welcome h1 { margin: 0; font-size: clamp(1.6rem, 4vw, 2.5rem); font-weight: 650; letter-spacing: -.04em; }
.welcome p { color: #5e5d55; margin: .65rem auto; max-width: 30rem; line-height: 1.55; }
.thread, .composer { width: min(100%, 790px); margin-inline: auto; }

.message {
  animation: enter-message 180ms ease-out;
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 22px 0;
}
.message + .message { border-top: 1px solid #ebe8e0; }
.content { min-width: 0; flex: 1; max-width: 70ch; }
.content p, .content li {
  line-height: 1.8;
  overflow-wrap: break-word;
  font-size: .97rem;
  letter-spacing: .002em;
}
.message-body { margin-top: 12px; }
.message-body p { margin: 0; white-space: pre-wrap; }
.message-body p + p { margin-top: 1.05em; }
.byline { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 10px; font-size: .93rem; }
.byline strong { font-weight: 720; }
.byline span { color: #6d6c64; font-size: .79rem; }
.byline .revision { color: #365244; }
.user { flex-direction: row-reverse; }
.user .content {
  flex: initial;
  max-width: min(90%, 65ch);
  padding: 13px 17px;
  background: #eeede7;
  border-radius: 14px;
}
.user .message-body { margin-top: 7px; }
.user .avatar { background: #eeede7; color: #545149; }
.avatar[data-member="plutus"] { background: #eee7dc; color: #665139; }
.avatar[data-member="solon"] { background: #ebe6ef; color: #5a4765; }
.chairman .content { padding: 17px 20px; background: #edf2ed; border-radius: 14px; }
.follow-up {
  margin-top: 16px !important;
  padding: 11px 14px;
  border-left: 3px solid #91b6a0;
  border-radius: 0 9px 9px 0;
  background: #eff6f0;
  color: #365244;
}
.recommendation {
  margin-top: 14px !important;
  padding: 11px 14px;
  border-radius: 9px;
  background: #f6f1e8;
  color: #5b4b35;
  font-weight: 600;
}
.reasoning { margin-top: 16px; color: #494c45; font-size: .9rem; }
.reasoning summary { font-weight: 650; }
.reasoning div { margin-top: 14px; }
.reasoning ul { margin: 8px 0; padding-left: 1.35rem; }
.reasoning li + li { margin-top: 8px; }

.composer-shell {
  padding: 8px 16px max(12px, env(safe-area-inset-bottom));
  border-top: 1px solid #e7e4dd;
  background: #fffefa;
}
.activity { padding: 0 0 8px; font-size: .84rem; color: #4d5a50; }
.input-row { display: flex; gap: 8px; align-items: flex-end; }
.composer textarea {
  flex: 1;
  min-width: 0;
  min-height: 52px;
  max-height: 23vh;
  padding: 10px 12px;
  resize: vertical;
  border: 1px solid #dddad1;
  border-radius: 9px;
  background: #fff;
  color: inherit;
}
.composer button {
  min-height: 42px;
  padding: 0 13px;
  border: 0;
  border-radius: 8px;
  background: #375648;
  color: white;
  font-size: .86rem;
  font-weight: 650;
}
.error { margin: 8px 0 0; color: #982b2b; font-size: .85rem; }

@media (max-width: 480px) {
  .bar, .brand, .actions { gap: 8px; }
  .bar { padding: 10px 12px; }
  .settings-panel { position: fixed; top: 56px; right: 12px; }
  .message { gap: 8px; }
  .thread .avatar { width: 27px; height: 27px; }
}

/* Olympus: an ambient council chamber, with activity driven by server events. */
.council-room {padding:18px 22px 0;background:linear-gradient(180deg,#f7f6f2 0%,#fbfaf7 100%);border-bottom:1px solid #e8e5dc}
.room-heading {display:flex;justify-content:space-between;align-items:center;gap:12px;max-width:1050px;margin:auto}
.room-heading h2 {font-family:Georgia,serif;font-size:1.25rem;letter-spacing:-.025em;font-weight:500;margin:3px 0 0;color:#373b3a}
.room-eyebrow {font-size:.62rem;font-weight:750;letter-spacing:.17em;color:#93846b}
.room-live {display:flex;align-items:center;gap:7px;font-size:.72rem;color:#77776f}
.live-dot {width:7px;height:7px;border-radius:50%;background:#8cb79a;box-shadow:0 0 0 4px #e6f1e7}
.room-stage {max-width:1050px;margin:12px auto 0;position:relative;min-height:205px;overflow:hidden;border:1px solid #e9e5db;border-bottom:0;border-radius:20px 20px 0 0;background:radial-gradient(ellipse at 50% 95%,#e4e8df 0%,transparent 64%),linear-gradient(140deg,#faf8f3,#f0f1ed);isolation:isolate}
.room-ambient {position:absolute;border-radius:50%;filter:blur(28px);opacity:.55;pointer-events:none}
.room-ambient-one {background:#e7d6b8;width:160px;height:120px;top:-75px;left:12%}
.room-ambient-two {background:#c9dedb;width:190px;height:130px;top:-65px;right:9%}
.room-avatars {position:relative;z-index:2;display:flex;justify-content:center;gap:clamp(8px,3vw,32px);padding:17px 16px 75px;flex-wrap:wrap}
.room-seat {display:flex;align-items:center;flex-direction:column;gap:3px;min-width:88px;max-width:130px;position:relative;transition:transform .4s ease}
.room-seat[data-state="speaking"] {transform:translateY(-7px)}
.room-avatar-wrap {position:relative;display:grid;place-items:center;padding:5px;border:1px solid #e3dfd6;border-radius:25px;background:#ffffffc7;box-shadow:0 9px 25px #585e4c15;transition:box-shadow .3s,border-color .3s}
.room-avatar-wrap :deep(.agent-avatar) {width:76px;height:76px;border-radius:19px}
.room-seat[data-state="thinking"] .room-avatar-wrap {border-color:#b4c5e6;box-shadow:0 0 0 4px #dce5f055}
.room-seat[data-state="typing"] .room-avatar-wrap {border-color:#a8d0b6;box-shadow:0 0 0 4px #d9ecdf88}
.room-seat[data-state="speaking"] .room-avatar-wrap {border-color:#d7b982;box-shadow:0 0 0 5px #e8d4ad70}
.room-status-light {position:absolute;right:1px;bottom:2px;width:11px;height:11px;border:2px solid #fff;border-radius:50%;background:#a5b4a7}
.room-seat[data-state="thinking"] .room-status-light {background:#91a9dd}
.room-seat[data-state="typing"] .room-status-light {background:#77bc91}
.room-seat[data-state="speaking"] .room-status-light {background:#dfae5c}
.room-seat strong {font-size:.8rem;color:#343b38;margin-top:4px}
.room-role {font-size:.65rem;color:#8b8981}
.room-activity {font-size:.65rem;color:#667d70;font-weight:600;min-height:1em}
.room-table {position:absolute;z-index:1;bottom:-76px;left:50%;transform:translateX(-50%);width:min(85%,680px);height:130px;border-radius:50%;background:linear-gradient(180deg,#d5c8b1,#b8ab95);border:7px solid #e6ddca;box-shadow:0 10px 0 #a69a86,0 20px 30px #5e625b25,inset 0 0 0 2px #f4ebdb}
.table-orbit {position:absolute;inset:15px;border:1px solid #f7efe0;border-radius:50%;opacity:.7}
.table-core {position:absolute;top:19px;left:50%;transform:translateX(-50%);font-size:1.3rem;color:#fff5e4}
@media(max-width:640px){.council-room{padding:13px 10px 0}.room-stage{min-height:190px}.room-avatars{gap:8px;padding:13px 5px 65px}.room-seat{min-width:64px;max-width:76px}.room-avatar-wrap{padding:3px;border-radius:16px}.room-avatar-wrap :deep(.agent-avatar){width:54px;height:54px;border-radius:13px}.room-seat strong{font-size:.7rem}.room-role{font-size:.6rem}.room-activity{font-size:.59rem}.room-heading h2{font-size:1.05rem}.room-live{font-size:.62rem}}
@media(prefers-reduced-motion:reduce){.room-seat{transition:none}}

.workspace{width:min(1050px,calc(100% - 24px));margin:12px auto;border:1px solid #e6e3da;border-radius:14px;background:#fffefa;max-height:38vh;display:flex;flex-direction:column;flex-shrink:0;overflow:hidden}.workspace-header{display:flex;justify-content:space-between;align-items:center;padding:10px 15px;border-bottom:1px solid #eeeae3}.workspace-header button,.workspace-tabs button,.workspace-edit button{border:1px solid #e6e3da;border-radius:8px;background:#f7f6f2;padding:7px 10px;cursor:pointer}.workspace-tabs{display:flex;gap:6px;overflow-x:auto;padding:9px 12px;border-bottom:1px solid #eeeae3}.workspace-tabs button[aria-current="page"]{background:#e4ece5;color:#355e43;font-weight:700}.workspace-body{overflow:auto;padding:12px 16px;font-size:.82rem}.workspace-body>p{color:#79766e}.workspace-item{border:1px solid #e9e5dd;border-radius:10px;padding:10px;margin:8px 0}.workspace-item p{white-space:pre-wrap;line-height:1.5}.workspace-item small{display:block;color:#817b70}.workspace-edit{display:flex;gap:6px;margin-top:8px}.workspace-edit input{min-width:0;flex:1;padding:7px;border:1px solid #e6e3da;border-radius:8px}.workspace-model{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 0}.workspace-model select{max-width:65%;padding:7px;border:1px solid #e6e3da;border-radius:8px}
.connection-error{font-size:.76rem;margin-top:7px}.connection-error button{background:transparent;border:1px solid #e1d6c7;border-radius:7px;padding:5px 8px;cursor:pointer}.connection-error p{margin:4px 0}
</style>
