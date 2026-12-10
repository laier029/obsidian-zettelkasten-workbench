import { runTurn } from '../../learning-agent/runtime.mjs';

// The existing raw-prompt facts path runs the same DSH provider without tools or history.
export async function oneShot(prompt, {directory, connection, fixture = false}) {
  if (!prompt.trim()) throw Error('The single-call baseline needs a prompt.');
  const result = await runTurn(
    {mode:'facts', materialId:'one-shot', question:prompt, evidence:[]},
    {directory, connection, fresh:true, rawPrompt:prompt, fixture}
  );
  const cost = modelCost(result.metrics);
  if (cost.requests !== 1 || cost.toolCalls !== 0) {
    throw Error('The single-call baseline exceeded its response or tool budget.');
  }
  return result;
}

// One assistant message represents one observed model response, including tool requests.
// Missing provider accounting is unknown, not zero. This counts completed responses, not HTTP retries.
export function modelCost(metrics) {
  const requests = metrics.events.filter(type => type === 'assistant/message').length;
  const usage = metrics.usage;
  const tokens = field => usage.length === requests && usage.every(row => Number.isFinite(row[field]))
    ? usage.reduce((total, row) => total + row[field], 0)
    : null;
  return {requests, inputTokens:tokens('inputTokens'), outputTokens:tokens('outputTokens'),
    toolCalls:metrics.calls.length};
}
