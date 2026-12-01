import React, { useMemo, useState } from 'react';
import {
  BarChart3, Building2, Calculator, CalendarRange, ChevronRight, ClipboardList, Globe2, FileText, Receipt, CreditCard,
  LayoutDashboard, LineChart, LogOut, Megaphone, Menu, PackageOpen, Radio, Search,
  Settings2, Tags, Target, Users, X,
} from 'lucide-react';
import { GlobalSettings, User } from '../types';
import { Brand } from './Brand';

export type Workspace = 'dashboard' | 'front' | 'tracking' | 'tourProgram' | 'growth' | 'admin';

interface Props {
  currentUser: User;
  settings: GlobalSettings;
  workspace: Workspace;
  currentPath: string;
  onNavigate: (workspace: Workspace, path?: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

type NavItem = {
  workspace: Workspace;
  path: string;
  label: string;
  detail: string;
  icon: React.ComponentType<any>;
  adminOnly?: boolean;
};

type NavSection = {
  label: string;
  items: NavItem[];
};

const cleanPath = (value: string) => value.replace(/\/+$/, '') || '/admin';

export function UnifiedBackOfficeShell({ currentUser, settings, workspace, currentPath, onNavigate, onLogout, children }: Props) {
  const [open, setOpen] = useState(false);

  const sections: NavSection[] = useMemo(() => [
    {
      label: 'ภาพรวม',
      items: [
        { workspace: 'dashboard', path: '/admin', label: 'ภาพรวมระบบ', detail: 'Dashboard Overview', icon: LayoutDashboard },
      ],
    },
    {
      label: 'งานขาย',
      items: [
        { workspace: 'dashboard', path: '/admin/quotations', label: 'ใบเสนอราคา', detail: 'Quotations', icon: FileText },
        { workspace: 'dashboard', path: '/admin/bookings', label: 'การจอง', detail: 'Bookings', icon: ClipboardList },
        { workspace: 'dashboard', path: '/admin/invoices', label: 'ใบแจ้งหนี้', detail: 'Invoices', icon: Receipt },
        { workspace: 'dashboard', path: '/admin/payments', label: 'รับชำระเงิน', detail: 'Payments', icon: CreditCard },
        { workspace: 'dashboard', path: '/admin/receipts', label: 'ใบเสร็จรับเงิน', detail: 'Receipts', icon: FileText },
        { workspace: 'front', path: '/admin/pricing', label: 'คำนวณราคา', detail: 'Pricing Desk', icon: Calculator },
        { workspace: 'admin', path: '/admin/settings/pricing', label: 'ศูนย์ตั้งราคา', detail: 'Flight · LAND · Visa · Margin', icon: Settings2, adminOnly: true },
        { workspace: 'admin', path: '/admin/settings/packages', label: 'โปรแกรมทัวร์', detail: 'Package · LAND Rate', icon: PackageOpen, adminOnly: true },
        { workspace: 'tracking', path: '/admin/customers', label: 'Customer Journey', detail: 'รายละเอียด / Workflow เดิม', icon: ClipboardList },
        { workspace: 'tourProgram', path: '/admin/tour-programs', label: 'จัดโปรแกรมทัวร์', detail: 'Itinerary · Flight · Festival', icon: CalendarRange },
        { workspace: 'admin', path: '/admin/settings', label: 'รายงานยอดขาย (ตรวจสอบ)', detail: 'Sales · Cost · Profit', icon: BarChart3, adminOnly: true },
      ],
    },
    {
      label: 'การตลาด',
      items: [
        { workspace: 'growth', path: '/admin/marketing', label: 'ภาพรวมการตลาด', detail: 'Visitors · LINE · Sales', icon: LineChart },
        { workspace: 'growth', path: '/admin/marketing/realtime', label: 'ผู้เข้าชมเรียลไทม์', detail: 'Online Now · Live Pages', icon: Radio },
        { workspace: 'growth', path: '/admin/marketing/funnel', label: 'Funnel & Retargeting', detail: 'Journey · Drop-off · Retarget', icon: Target },
        { workspace: 'growth', path: '/admin/marketing/audience', label: 'Audience & Tags', detail: 'Website · LINE · CRM', icon: Tags },
        { workspace: 'growth', path: '/admin/marketing/meta', label: 'Facebook Pixel', detail: 'Meta Pixel · CAPI · Events', icon: Target },
        { workspace: 'growth', path: '/admin/marketing/google', label: 'Google Analytics & Ads', detail: 'Google Tag · GA4 · Ads', icon: BarChart3 },
      ],
    },
    {
      label: 'เว็บไซต์ & LINE',
      items: [
        { workspace: 'growth', path: '/admin/marketing/line', label: 'LINE OA & Broadcast', detail: 'Message · Image · Flex · CTA', icon: Megaphone },
        { workspace: 'growth', path: '/admin/marketing/website', label: 'เว็บไซต์', detail: 'Public · Price · Publish', icon: Globe2 },
        { workspace: 'growth', path: '/admin/marketing/seo', label: 'SEO', detail: 'Search · Migration', icon: Search },
      ],
    },
    {
      label: 'ข้อมูลหลัก',
      items: [
        { workspace: 'admin', path: '/admin/settings/company', label: 'บริษัท & เอกสาร', detail: 'Logo · Bank · VAT', icon: Building2, adminOnly: true },
        { workspace: 'admin', path: '/admin/settings/users', label: 'ผู้ใช้งาน', detail: 'Team Access', icon: Users, adminOnly: true },
      ],
    },
  ], []);

  const visibleSections = sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.adminOnly || currentUser.role === 'admin'),
    }))
    .filter((section) => section.items.length > 0);

  const visibleItems = visibleSections.flatMap((section) => section.items);
  const normalizedPath = cleanPath(currentPath);
  const activePath = visibleItems
    .filter((item) => item.path === '/admin'
      ? normalizedPath === '/admin'
      : normalizedPath === item.path || normalizedPath.startsWith(`${item.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0]?.path;

  const activeItem = visibleItems.find((item) => item.path === activePath)
    || visibleItems.find((item) => item.workspace === workspace)
    || visibleItems[0];

  function handleNavigate(item: NavItem) {
    onNavigate(item.workspace, item.path);
    setOpen(false);
  }

  return <div className="unified-backoffice-shell unified-backoffice-shell--single-nav">
    <aside className={`unified-sidebar unified-sidebar--flat ${open ? 'open' : ''}`}>
      <div className="unified-sidebar-brand">
        <Brand light logoUrl={settings.logoUrl}/>
        <button className="unified-sidebar-close" onClick={() => setOpen(false)} aria-label="ปิดเมนู"><X/></button>
      </div>

      <div className="unified-sidebar-caption unified-sidebar-caption--compact">
        <span>BHUTAN CENTER</span>
        <strong>Back Office</strong>
        <small>Pricing · CRM · Website · LINE</small>
      </div>

      <nav className="unified-sidebar-nav unified-sidebar-nav--flat">
        {visibleSections.map((section) => <section className="unified-flat-section" key={section.label}>
          <div className="unified-flat-section-title">{section.label}</div>
          <div className="unified-flat-section-items">
            {section.items.map((item) => {
              const active = item.path === activePath;
              const Icon = item.icon;
              return <button key={item.path} className={active ? 'active' : ''} onClick={() => handleNavigate(item)}>
                <i><Icon/></i>
                <span><strong>{item.label}</strong><small>{item.detail}</small></span>
                <ChevronRight/>
              </button>;
            })}
          </div>
        </section>)}
      </nav>

      <div className="unified-sidebar-footer">
        <a href="/" target="_blank" rel="noreferrer"><Globe2/><span>เปิดเว็บไซต์</span><b>↗</b></a>
        <div className="unified-sidebar-user">
          <i>{currentUser.name?.[0]?.toUpperCase() || 'U'}</i>
          <span><strong>{currentUser.name}</strong><small>{currentUser.role === 'admin' ? 'Administrator' : 'Staff'}</small></span>
          <button onClick={onLogout} title="ออกจากระบบ"><LogOut/></button>
        </div>
      </div>
    </aside>

    {open && <button className="unified-sidebar-overlay" onClick={() => setOpen(false)} aria-label="ปิดเมนู"/>}

    <section className="unified-workspace">
      <header className="unified-mobile-topbar">
        <button onClick={() => setOpen(true)} aria-label="เปิดเมนู"><Menu/></button>
        <div><small>{activeItem?.detail || 'BACK OFFICE'}</small><strong>{activeItem?.label || 'ภาพรวมระบบ'}</strong></div>
        <span>{currentUser.name?.[0]?.toUpperCase() || 'U'}</span>
      </header>
      <div className="unified-workspace-content">{children}</div>
    </section>
  </div>;
}
