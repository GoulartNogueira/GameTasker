// Service-role DB client, auth and HTTP helpers shared by the edge functions.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

export const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

/** Throws on error. Data is null only for maybeSingle() with no row; callers handle that case. */
export function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

/** The signed-in user calling the function. */
export async function userId(req: Request): Promise<string> {
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer /, '')
  const { data, error } = jwt ? await db.auth.getUser(jwt) : { data: { user: null }, error: null }
  if (error || !data.user) throw new HttpError(401, 'Not signed in')
  return data.user.id
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** Wraps a handler with CORS preflight and error → JSON response. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
    try {
      return await handler(req)
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (status === 500) console.error(e)
      return json({ error: (e as Error).message }, status)
    }
  })
}
