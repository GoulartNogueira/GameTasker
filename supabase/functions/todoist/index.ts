// Todoist link. Routes (last path segment):
//   authorize  (user)    → { url } to start OAuth
//   connect    (Todoist) ← OAuth redirect; stores tokens, back to the app
//   pull       (user)    → apply Todoist changes; { connected, changed }
//   push       (user)    → send pending QuestGuide changes
//   disconnect (user)
//   webhook    (Todoist) ← any change: just pull for that user (payload ignored; it can be late or out of order)
import { account, CLIENT_ID, oauthToken, pull, push, sign, syncApi } from '../_shared/todoist.ts'
import { check, db, HttpError, json, serve, userId } from '../_shared/server.ts'

const APP_URL = Deno.env.get('APP_URL') ?? ''
const REDIRECT_URI = Deno.env.get('TODOIST_REDIRECT_URI') ?? `${Deno.env.get('SUPABASE_URL')}/functions/v1/todoist/connect`
const STATE_TTL = 15 * 60_000

function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.min(a.length, b.length); i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

serve(async (req) => {
  const route = new URL(req.url).pathname.split('/').pop()

  if (route === 'webhook') {
    const body = await req.text()
    if (!safeEqual(req.headers.get('X-Todoist-Hmac-SHA256') ?? '', await sign(body))) throw new HttpError(401, 'Bad signature')
    const acct = await account({ todoist_user_id: String(JSON.parse(body).user_id) })
    if (!acct) return json({ ok: true })
    // Busy (another pull running): fail so Todoist redelivers later.
    if ((await pull(acct)) === null) throw new HttpError(503, 'Busy')
    await push(acct) // e.g. parents that auto-completed here
    return json({ ok: true })
  }

  if (route === 'connect') {
    const url = new URL(req.url)
    const [uid, exp, sig] = (url.searchParams.get('state') ?? '').split('.')
    const code = url.searchParams.get('code')
    if (!code || !sig || Number(exp) < Date.now() || !safeEqual(sig, await sign(`${uid}.${exp}`))) throw new HttpError(400, 'Invalid OAuth callback')
    const tokens = await oauthToken({ code, redirect_uri: REDIRECT_URI })
    const me = await syncApi(tokens.access_token, { sync_token: '*', resource_types: ['user'] })
    check(
      await db.from('todoist_accounts').upsert({
        user_id: uid,
        todoist_user_id: String(me.user.id),
        refresh_token: null,
        ...tokens,
        sync_token: '*', // first pull imports everything; linked tasks are matched by todoist_id
        projects: {},
        inbox_id: null,
      }),
    )
    return Response.redirect(APP_URL || new URL('/', req.url).toString(), 302)
  }

  const uid = await userId(req)
  if (route === 'authorize') {
    const state = `${uid}.${Date.now() + STATE_TTL}`
    const q = new URLSearchParams({ client_id: CLIENT_ID, scope: 'data:read_write,data:delete', state: `${state}.${await sign(state)}`, redirect_uri: REDIRECT_URI })
    return json({ url: `https://app.todoist.com/oauth/authorize?${q}` })
  }
  if (route === 'disconnect') {
    check(await db.from('todoist_accounts').delete().eq('user_id', uid))
    return json({ connected: false })
  }

  const acct = await account({ user_id: uid })
  if (!acct) return json({ connected: false })
  if (route === 'pull') return json({ connected: true, changed: (await pull(acct)) ?? false })
  if (route === 'push') {
    await push(acct)
    return json({ connected: true })
  }
  throw new HttpError(404, 'Unknown route')
})
