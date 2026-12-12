import {
  AlertTriangle,
  Bell,
  BrainCircuit,
  ClipboardList,
  Compass,
  LayoutDashboard,
  Map,
  Navigation,
  Radio,
  Send,
  Settings,
  ShieldAlert,
  Trees,
  User,
  Users,
  type LucideProps,
} from "lucide-react";
import type { NavIconName } from "@/types";

const ICON_MAP = {
  "layout-dashboard": LayoutDashboard,
  map: Map,
  "alert-triangle": AlertTriangle,
  radio: Radio,
  compass: Compass,
  "brain-circuit": BrainCircuit,
  "shield-alert": ShieldAlert,
  users: Users,
  trees: Trees,
  "clipboard-list": ClipboardList,
  settings: Settings,
  bell: Bell,
  send: Send,
  navigation: Navigation,
  user: User,
} as const;

interface IconResolverProps extends LucideProps {
  name: NavIconName;
}

export function IconResolver({ name, ...props }: IconResolverProps) {
  const IconComponent = ICON_MAP[name];
  return <IconComponent {...props} />;
}
