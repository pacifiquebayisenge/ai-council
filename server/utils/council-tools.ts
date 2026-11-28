export type CalculatorOperation = "add" | "subtract" | "multiply" | "divide" | "percentage";
export interface CalculatorRequest { operation: CalculatorOperation; a: number; b: number }
export interface CalculatorResult extends CalculatorRequest { result: number; source: "local-calculator" }

/** A deterministic, network-free tool. No eval and no model-generated code execution. */
export function runCalculator(request: CalculatorRequest): CalculatorResult {
  const { operation, a, b } = request;
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error("Operands must be finite numbers");
  let result: number;
  switch (operation) {
    case "add": result = a + b; break;
    case "subtract": result = a - b; break;
    case "multiply": result = a * b; break;
    case "divide":
      if (b === 0) throw new Error("Division by zero");
      result = a / b;
      break;
    case "percentage": result = a * b / 100; break;
    default: throw new Error("Unsupported calculator operation");
  }
  if (!Number.isFinite(result)) throw new Error("Result is not finite");
  return { operation, a, b, result, source: "local-calculator" };
}
