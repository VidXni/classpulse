  // CORS + JSON helpers shared by every Edge Function.
  // The browser calls `ask` from another origin (localhost / workers.dev),
  // so every response -- including errors -- must carry these headers,
  // or the browser hides the real error behind a generic CORS failure.
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  })
}