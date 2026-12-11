// Game actions that earn or take back XP and coins, or change the build (skills, stats, shop, gear). The client shows their effects optimistically; this is the record.
import { build, complete, review, totals, uncomplete } from '../_shared/game.ts'
import { BUILD_ACTIONS } from '../../../src/game/progression.ts'
import { HttpError, json, serve, userId } from '../_shared/server.ts'

serve(async (req) => {
  const uid = await userId(req)
  const body = await req.json()
  if (body.action === 'complete') await complete(uid, body.id, new Date(), body.day)
  else if (body.action === 'uncomplete') await uncomplete(uid, body.id)
  else if (body.action === 'review') await review(uid, body.doneIds ?? [])
  else if (BUILD_ACTIONS.includes(body.action)) await build(uid, body)
  else throw new HttpError(400, 'Unknown action')
  return json(await totals(uid))
})
