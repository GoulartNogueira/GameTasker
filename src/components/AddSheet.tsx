import { Dialog } from '@base-ui/react/dialog'
import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { dayLabel } from '@/lib/utils'
import { QuickAdd } from './QuickAdd'
import type { TreeCtx } from './TaskTree'

/** The one way to add a quest: a floating + (or "q") opening quick-add in a bottom sheet. */
export function AddButton({ ctx, defaultDay }: { ctx: TreeCtx; defaultDay?: string }) {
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
      <Dialog.Trigger
        aria-label="New quest (q)"
        title="New quest (q)"
        className="fixed right-[max(1rem,calc(50%-14rem+1rem))] bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:right-[max(1.5rem,calc(50%-32rem+1rem))] md:bottom-6 z-20 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-95"
      >
        <Plus className="size-7" />
      </Dialog.Trigger>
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
