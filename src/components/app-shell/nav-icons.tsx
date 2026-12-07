import { AlarmClock, ChartColumn, Workflow, Briefcase, Building2, CalendarDays, Gift, Home, Layers, ListChecks, Magnet, Mail, Megaphone, PanelsTopLeft, FileSignature, Package, SearchCheck, Share2, ShoppingBag, Users, type LucideIcon } from 'lucide-react'
import type { NavKey } from '@/features/accounts/modules'

export const NAV_ICONS: Record<NavKey, LucideIcon> = {
  home: Home,
  contacts: Users,
  companies: Building2,
  orders: ShoppingBag,
  products: Package,
  tasks: ListChecks,
  deals: Briefcase,
  reminders: AlarmClock,
  campaigns: Megaphone,
  automations: Workflow,
  lists: Mail,
  events: CalendarDays,
  loyalty: Gift,
  reports: ChartColumn,
  segments: Layers,
  landing: PanelsTopLeft,
  contracts: FileSignature,
  seo: SearchCheck,
  social: Share2,
  growth: Magnet,
}
