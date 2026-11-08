import type { Metadata } from 'next'
import { getScheduleData } from '@/lib/dashboard-data'
import { NoDevice } from '@/components/no-device'
import { ScheduleForm } from './schedule-form'

export const metadata: Metadata = { title: 'Configurações · Porta Inteligente' }
export const dynamic = 'force-dynamic'

export default async function ConfiguracoesPage() {
  const data = await getScheduleData()
  if (!data) return <NoDevice />

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Configurações</h1>
        <p className="mt-1 text-sm text-ink-2">
          Troca automática entre <strong className="font-medium text-ink">aberto ao público</strong> e{' '}
          <strong className="font-medium text-ink">segurança</strong> conforme o horário de funcionamento.
        </p>
      </div>
      <ScheduleForm
        deviceId={data.device.id}
        initialEnabled={data.settings?.enabled ?? false}
        timezone={data.settings?.timezone ?? 'America/Recife'}
        initialIntervals={data.intervals}
      />
    </div>
  )
}
