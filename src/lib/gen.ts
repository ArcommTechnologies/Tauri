// Generation settings. Defaults are starting points per model family, not measurements:
// larger windows cost memory (and reload the model when changed), so they stay editable.

export const CTX_CHOICES = [4096, 8192, 16384, 32768];

/** No cap on reply length other than the context window; a cut-off is then reported, not silent. */
export const NUM_PREDICT = -1;

const REASONING = /(deepseek-r1|qwen3|qwq|gpt-oss|magistral|reasoning)/;
const CODING = /(coder|codestral|codegemma|devstral|starcoder|deepseek-coder)/;

/** Reasoning and coding models spend many tokens before or while answering, so they get more room. */
export function defaultCtx(model: string): number {
  const n = model.toLowerCase();
  if (REASONING.test(n) || CODING.test(n)) return 16384;
  return 8192;
}

export function ctxFor(model: string, overrides?: Record<string, number>): number {
  return overrides?.[model] ?? defaultCtx(model);
}

export const ctxLabel = (n: number) => `${Math.round(n / 1024)}K`;

/** Rough token count for English text and code. Only used when Ollama gave no real count. */
export const estimateTokens = (chars: number) => Math.ceil(chars / 3.5);

export const CONTINUE_PROMPT =
  "Continue exactly where your previous reply stopped. Do not repeat anything you already wrote and do not add an introduction.";

export const INTERRUPTED_TEXT = "The connection to Ollama ended before this reply was finished.";
