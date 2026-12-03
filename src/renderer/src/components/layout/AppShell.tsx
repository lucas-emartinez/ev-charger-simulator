import { Header } from './Header'
import { TabBar } from './TabBar'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import { ConsolePanel } from './ConsolePanel'
import { useUiStore } from '@/stores/ui-store'
import { useInstanceStore } from '@/stores/instance-store'
import { EvseDashboard } from '@/components/dashboard/EvseDashboard'
import { ChargerConfigPanel } from '@/components/charger/ChargerConfig'
import { ScenarioPanel } from '@/components/scenarios/ScenarioPanel'
import { ConfigPanel } from '@/components/configuration/ConfigPanel'
import { AdvancedPanel } from '@/components/advanced/AdvancedPanel'
import { NetworkPanel } from '@/components/network/NetworkPanel'

const TAB_CONTENT: Record<string, React.ComponentType<{ instanceId: string }>> = {
  dashboard: EvseDashboard,
  charger: ChargerConfigPanel,
  scenarios: ScenarioPanel,
  configuration: ConfigPanel,
  advanced: AdvancedPanel,
  network: NetworkPanel,
}

export function AppShell() {
  const activeTab = useUiStore((s) => s.activeTab)
  const activeInstanceId = useInstanceStore((s) => s.activeInstanceId)
  const Content = TAB_CONTENT[activeTab] ?? EvseDashboard

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <Header instanceId={activeInstanceId} />
      <TabBar />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-8 py-6">
            <Content instanceId={activeInstanceId} />
          </div>
          <ConsolePanel instanceId={activeInstanceId} />
        </main>
      </div>
      <StatusBar instanceId={activeInstanceId} />
    </div>
  )
}
