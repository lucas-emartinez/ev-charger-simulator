import { cn } from '@/lib/cn'
import { useUiStore } from '@/stores/ui-store'
import {
  LayoutDashboard,
  Settings2,
  Play,
  Sliders,
  Wrench,
  Wifi,
  ChevronLeft,
  ChevronRight,
  Zap,
} from 'lucide-react'

const NAV_ITEMS = [
  { id: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard },
  { id: 'charger' as const, label: 'Charger Config', icon: Settings2 },
  { id: 'scenarios' as const, label: 'Scenarios', icon: Play },
  { id: 'configuration' as const, label: 'Device Model', icon: Sliders },
  { id: 'advanced' as const, label: 'Advanced', icon: Wrench },
  { id: 'network' as const, label: 'Network', icon: Wifi },
]

export function Sidebar() {
  const { activeTab, sidebarCollapsed, setActiveTab, toggleSidebar } = useUiStore()

  return (
    <aside
      className={cn(
        'flex flex-col border-r border-border bg-surface transition-all duration-200',
        sidebarCollapsed ? 'w-14' : 'w-52'
      )}
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-3.5">
        <Zap className="h-5 w-5 shrink-0 text-primary" />
        {!sidebarCollapsed && (
          <span className="text-sm font-semibold text-text truncate">OCPP Simulator</span>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-3 py-3">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={cn(
              'flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors',
              activeTab === id
                ? 'bg-primary/15 text-primary'
                : 'text-text-muted hover:bg-surface-hover hover:text-text'
            )}
            title={sidebarCollapsed ? label : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span className="truncate">{label}</span>}
          </button>
        ))}
      </nav>

      <button
        onClick={toggleSidebar}
        className="flex items-center justify-center border-t border-border py-2.5 text-text-muted hover:text-text transition-colors"
      >
        {sidebarCollapsed ? (
          <ChevronRight className="h-4 w-4" />
        ) : (
          <ChevronLeft className="h-4 w-4" />
        )}
      </button>
    </aside>
  )
}
