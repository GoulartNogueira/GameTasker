import { createClient } from '@supabase/supabase-js'

declare const __SUPABASE_URL__: string
declare const __SUPABASE_KEY__: string

/** Shown on screen by App instead of a blank page when the build lacks config. */
export const configError =
  !__SUPABASE_URL__ || !__SUPABASE_KEY__
    ? `Missing Supabase ${!__SUPABASE_URL__ ? 'URL' : 'key'}. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or the NEXT_PUBLIC_SUPABASE_* names from the Vercel integration), then rebuild/redeploy.`
    : null

export const supabase = createClient(__SUPABASE_URL__ || 'http://localhost', __SUPABASE_KEY__ || 'missing')
