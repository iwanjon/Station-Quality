// Types for TypeScript apps (Station Quality). The package itself is plain JS.
import type { CSSProperties, MouseEvent, ReactElement, ReactNode } from 'react';

export interface MenuItem {
  label: string;
  icon?: string;
  /** "station-quality" (the default), "waveform-viewer", "inventaris-alat" */
  app?: string;
  path?: string;
  /** Waveform viewer tab: "fdsn" or "local" */
  mode?: string;
  newTab?: boolean;
  children?: MenuItem[];
}

export interface FooterItem {
  label: string;
  icon: string;
  onClick: () => void;
  tone?: 'danger';
}

export interface StationSidebarProps {
  /** The app showing the sidebar, for example "station-quality". */
  app: string;
  /** Addresses of the other apps; an item of an app without one is shown greyed out. */
  appUrls?: Record<string, string | undefined>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isActive?: (item: MenuItem) => boolean;
  /** Called on a plain click; call event.preventDefault() to open the page yourself. */
  onNavigate?: (item: MenuItem, event: MouseEvent<HTMLAnchorElement>) => void;
  items?: MenuItem[];
  footerItems?: FooterItem[];
  brand?: ReactNode;
  className?: string;
  /** May set --ss-top and --ss-z. */
  style?: CSSProperties & Record<`--${string}`, string | number>;
}

export function StationSidebar(props: StationSidebarProps): ReactElement;
export const menu: MenuItem[];
