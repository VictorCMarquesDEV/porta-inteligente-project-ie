import { getDashboardData } from '@/lib/dashboard-data'
import { Dashboard } from '@/components/dashboard/dashboard'
import { NoDevice } from '@/components/no-device'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const data = await getDashboardData()
  if (!data) return <NoDevice />
  return <Dashboard key={data.summary.day_start} initial={data} />
}
