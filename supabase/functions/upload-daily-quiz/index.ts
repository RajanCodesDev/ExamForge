import {
  canonicalDailyQuizHash,
  validateDailyQuizPayload,
} from './validation.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-upload-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function constantTimeEqual(left: string, right: string): boolean {
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index += 1) {
    difference |=
      (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return json(405, { ok: false, error: 'Method not allowed. Use POST.' });
  }

  const expectedToken = Deno.env.get('DAILY_QUIZ_UPLOAD_TOKEN') ?? '';
  if (!expectedToken) {
    return json(500, {
      ok: false,
      error: 'DAILY_QUIZ_UPLOAD_TOKEN is not configured on the server.',
    });
  }
  const suppliedToken = (request.headers.get('x-upload-token') ?? '').trim();
  if (!suppliedToken || !constantTimeEqual(suppliedToken, expectedToken)) {
    return json(401, { ok: false, error: 'Invalid or missing x-upload-token.' });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return json(400, { ok: false, error: 'Request body must be valid JSON.' });
  }

  const validation = validateDailyQuizPayload(rawBody);
  if (!validation.ok) {
    return json(422, {
      ok: false,
      error: 'Daily Quiz payload failed validation.',
      details: validation.errors,
    });
  }
  const payload = validation.value;

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return json(500, { ok: false, error: 'Supabase service configuration is missing.' });
  }

  const contentHash = await canonicalDailyQuizHash(payload);
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  };
  const tableUrl = `${supabaseUrl}/rest/v1/daily_quizzes`;

  const existingResponse = await fetch(
    `${tableUrl}?quiz_date=eq.${payload.date}&paper=eq.${encodeURIComponent(payload.paper)}&select=revision,content_hash,published`,
    { headers },
  );
  if (!existingResponse.ok) {
    return json(502, {
      ok: false,
      error: 'Could not read the existing Daily Quiz row.',
      details: await existingResponse.text(),
    });
  }
  const existingRows = (await existingResponse.json()) as Array<{
    revision: number;
    content_hash: string;
    published: boolean;
  }>;
  const existing = existingRows[0];

  if (existing && existing.published && existing.content_hash === contentHash) {
    return json(200, {
      ok: true,
      status: 'unchanged',
      date: payload.date,
      paper: payload.paper,
      revision: Number(existing.revision),
    });
  }

  const revision = existing ? Math.max(1, Number(existing.revision)) + 1 : 1;
  const now = new Date().toISOString();
  const writeResponse = await fetch(`${tableUrl}?on_conflict=quiz_date,paper`, {
    method: 'POST',
    headers: {
      ...headers,
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify({
      quiz_date: payload.date,
      paper: payload.paper,
      revision,
      content_hash: contentHash,
      payload,
      published: true,
      uploaded_at: now,
      updated_at: now,
    }),
  });
  if (!writeResponse.ok) {
    return json(502, {
      ok: false,
      error: 'Could not store the Daily Quiz row.',
      details: await writeResponse.text(),
    });
  }
  const savedRows = (await writeResponse.json()) as Array<{ revision?: number }>;
  const savedRevision = savedRows[0]?.revision ?? revision;
  return json(existing ? 200 : 201, {
    ok: true,
    status: existing ? 'updated' : 'created',
    date: payload.date,
    paper: payload.paper,
    revision: Number(savedRevision),
  });
});
