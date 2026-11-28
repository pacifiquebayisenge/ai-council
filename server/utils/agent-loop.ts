import { generateCouncilReply } from "./council-ollama";
import { runCalculator, type CalculatorRequest } from "./council-tools";

export type AgentAction = "SPEAK" | "WAIT" | "DONE";
export interface AgentStep {
  action: "SPEAK" | "WAIT" | "DONE" | "TOOL" | "REQUEST_WEB";
  reason: string;
  calculation?: CalculatorRequest;
  webQuery?: string;
}
export interface AgentToolEvidence {
  tool: "calculator";
  input: CalculatorRequest;
  output: ReturnType<typeof runCalculator>;
}
export interface AgentCycleResult {
  action: AgentAction;
  reason: string;
  evidence: AgentToolEvidence[];
  steps: number;
}

function parseDecision(raw: string): AgentStep {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Invalid agent decision");
  const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Partial<AgentStep>;
  const action = parsed.action;
  if (action !== "SPEAK" && action !== "WAIT" && action !== "DONE" && action !== "TOOL" && action !== "REQUEST_WEB") {
    throw new Error("Unsupported agent action");
  }
  return { action, reason: typeof parsed.reason === "string" ? parsed.reason.slice(0, 160) : "", calculation: parsed.calculation, webQuery: typeof parsed.webQuery === "string" ? parsed.webQuery.slice(0,400) : undefined };
}

/**
 * Bounded local Observe -> Decide -> Act -> Verify loop.
 * Tools are allowlisted and deterministic; never execute model-generated code.
 * An agent can call multiple tools before deciding whether to speak.
 */
export async function runAgentCycle(input: {
  model: string;
  name: string;
  systemPrompt: string;
  question: string;
  userFacts: string;
  discussion: {speaker:string;message:string}[];
  arguments: {kind:string;text:string}[];
  signal: AbortSignal;
  keepAlive: number;
  maxSteps?: number;
  onStep?: (step: AgentStep, index: number) => void;
  onTool?: (evidence: AgentToolEvidence) => void;
  onWebRequest?: (query:string)=>void;
}): Promise<AgentCycleResult> {
  const maxSteps = Math.max(1, Math.min(input.maxSteps ?? 3, 4));
  const evidence: AgentToolEvidence[] = [];
  const failedTools: string[] = [];
  for (let step = 0; step < maxSteps; step++) {
    if (input.signal.aborted) throw new Error("Agent cycle cancelled");
    const raw = await generateCouncilReply({
      model: input.model,
      prompt: `${input.systemPrompt}
You are deciding your NEXT action, not writing a public response.
Question: ${input.question}
Confirmed USER facts (override all hypothetical examples): ${input.userFacts}
Recent discussion: ${JSON.stringify(input.discussion.slice(-6))}
Shared argument ledger: ${JSON.stringify(input.arguments.slice(-12))}
Verified results from YOUR tools: ${JSON.stringify(evidence)}
Tool errors: ${JSON.stringify(failedTools)}
Choose TOOL only when a calculation is genuinely needed, and use actual supplied numbers.
Choose SPEAK if you can make a new useful contribution supported by the discussion or verified tool results.
Choose REQUEST_WEB when fresh public information is essential. This only asks permission; it NEVER accesses the internet. Provide webQuery.\nChoose WAIT if another participant should speak. Choose DONE if nothing useful remains.
Do not repeat tool calls with identical inputs. Never invent a user constraint.
Return ONLY JSON:
{"action":"SPEAK|WAIT|DONE|TOOL|REQUEST_WEB","webQuery":"specific search","reason":"one short sentence","calculation":{"operation":"add|subtract|multiply|divide|percentage","a":0,"b":0}}`,
      options: { temperature: 0.1, num_ctx: 4096, num_predict: 160 },
      keep_alive: input.keepAlive,
    }, input.signal, () => {});
    const decision = parseDecision(raw);
    input.onStep?.(decision, step + 1);
    if (decision.action === "REQUEST_WEB") {
      if (decision.webQuery?.trim()) input.onWebRequest?.(decision.webQuery.trim());
      return { action: "WAIT", reason: "Web research requires explicit user approval", evidence, steps: step + 1 };
    }
    if (decision.action !== "TOOL") return { action: decision.action, reason: decision.reason, evidence, steps: step + 1 };
    if (!decision.calculation || !["add","subtract","multiply","divide","percentage"].includes(decision.calculation.operation)) {
      failedTools.push("Invalid calculator arguments");
      continue;
    }
    const duplicate = evidence.some(item => JSON.stringify(item.input) === JSON.stringify(decision.calculation));
    if (duplicate) {
      failedTools.push("Duplicate calculator request");
      continue;
    }
    try {
      const output = runCalculator(decision.calculation);
      const item: AgentToolEvidence = { tool: "calculator", input: decision.calculation, output };
      evidence.push(item);
      input.onTool?.(item);
    } catch (error) {
      failedTools.push(String(error));
    }
  }
  // After tool use, allow the agent to communicate verified results rather than silently dropping them.
  return { action: evidence.length ? "SPEAK" : "DONE", reason: "Action budget exhausted", evidence, steps: maxSteps };
}
