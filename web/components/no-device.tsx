export function NoDevice() {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-line bg-surface p-8 text-center">
      <h1 className="text-lg font-semibold">Nenhuma placa cadastrada</h1>
      <p className="mt-2 text-sm text-ink-2">
        Rode o script <code className="rounded bg-surface-2 px-1">supabase/scripts/create_device.sql</code> no SQL
        Editor do Supabase. Ele cria a placa e mostra o token que vai no firmware.
      </p>
    </div>
  )
}
