import { Dialog } from '@base-ui/react/dialog'
import { useEffect, useState } from 'react'
import { dayLabel } from '@/lib/utils'
import { QuickAdd } from './QuickAdd'
import type { TreeCtx } from './TaskTree'

/** Keyboard shortcut "q": quick-add in a bottom sheet, from anywhere. Blocks have their own inline add. */
export function AddShortcut({ ctx, defaultDay }: { ctx: TreeCtx; defaultDay?: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key === 'q' && !e.metaKey && !e.ctrlKey && !e.altKey && !el.closest('input,textarea,[contenteditable],[role=dialog]')) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/30 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-md rounded-t-2xl bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-xl transition-transform data-[ending-style]:translate-y-full data-[starting-style]:translate-y-full">
          <Dialog.Title className="sr-only">New quest</Dialog.Title>
          <QuickAdd
            ctx={ctx}
            autoFocus
            defaultDay={defaultDay}
            placeholder={defaultDay ? `Quest for ${dayLabel(defaultDay, ctx.today).toLowerCase()}…` : 'New quest…'}
            onCancel={() => setOpen(false)}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
