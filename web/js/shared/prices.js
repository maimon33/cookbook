// Rough USD list prices for cost estimates in the admin UI. Not fetched: update by hand when providers change prices.
// Checked 2026-12-01: platform.claude.com pricing, aistudio.google.com/docs/pricing (paid tier, 1K images), Workers AI flux-1-schnell.

const PER_MTOK = { 'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-5': [2, 10] };
const PER_IMAGE = { 'gemini:gemini-3.1-flash-image': 0.067, 'gemini:gemini-3.1-flash-lite-image': 0.0336, 'gemini:gemini-2.5-flash-image': 0.039, cloudflare: 0.001, search: 0 };
// One recipe task (enrich / translate / steps): prompt + recipe in, recipe + thinking out.
const RECIPE_TOKENS = [3000, 3000];

export const tokenCost = (model, tokensIn, tokensOut) => PER_MTOK[model] && (PER_MTOK[model][0] * tokensIn + PER_MTOK[model][1] * tokensOut) / 1e6;
export const textPrice = (model) => tokenCost(model, ...RECIPE_TOKENS);
export const imagePrice = (source) => PER_IMAGE[source];
export const usd = (n) => (n == null ? '' : n === 0 ? '$0' : `~$${n < 0.01 ? n.toFixed(3) : n.toFixed(2)}`);
