export function ErrorScreen({ message }: { message: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-6">
      <h1 className="text-xl font-bold">⚠️ Something went wrong</h1>
      <p className="rounded-md border bg-muted p-3 font-mono text-sm break-words">{message}</p>
      <button className="self-start text-sm underline" onClick={() => location.reload()}>
        Reload
      </button>
    </main>
  )
}
