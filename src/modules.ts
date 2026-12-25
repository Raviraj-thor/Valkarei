import {
  House,
  UserCog,
  ScrollText,
  Users,
  Building2,
  Contact,
  Target,
  ListChecks,
  CalendarDays,
  Megaphone,
  BriefcaseBusiness,
  ChartColumn,
  LayoutDashboard,
  Boxes,
  Database,
  PanelsTopLeft,
  ClipboardList,
  Workflow,
  Settings,
} from 'lucide-react'
const icons = [
  House,
  Users,
  Building2,
  Contact,
  Target,
  ListChecks,
  CalendarDays,
  Megaphone,
  BriefcaseBusiness,
  ChartColumn,
  LayoutDashboard,
  Boxes,
  Database,
  PanelsTopLeft,
  ClipboardList,
  Workflow,
  Settings,
  UserCog,
  ScrollText,
  LayoutDashboard,
]
export const modules =
  'Home|Leads|Accounts|Contacts|Opportunities|Tasks|Calendar|Campaigns|Cases|Reports|Dashboards|Custom Objects|Object Manager|Lightning App Builder|Form Builder|Flow Builder|Setup|User Management|Audit Logs|Page Layouts'
    .split('|')
    .map((name, i) => ({
      name,
      Icon: icons[i],
      adminOnly: i >= 12,
      path:
        name === 'Lightning App Builder'
          ? '/app-builder'
          : name === 'User Management'
            ? '/users'
            : '/' + name.toLowerCase().replaceAll(' ', '-'),
    }))
