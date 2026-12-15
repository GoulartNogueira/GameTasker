// Game actions that earn or take back XP and coins, or buy a Streak Shield. The client shows their effects optimistically; this is the record.
import { buyShield, complete, review, totals, uncomplete } from '../_shared/game.ts'
import { HttpError, json, serve, userId } from '../_shared/server.ts'

serve(async (req) => {
  const uid = await userId(req)
  const body = await req.json()
  if (body.action === 'complete') await complete(uid, body.id, new Date(), body.day)
  else if (body.action === 'uncomplete') await uncomplete(uid, body.id)
  else if (body.action === 'review') await review(uid, body.doneIds ?? [])
  else if (body.action === 'buyShield') await buyShield(uid)
  else throw new HttpError(400, 'Unknown action')
  return json(await totals(uid))
})
