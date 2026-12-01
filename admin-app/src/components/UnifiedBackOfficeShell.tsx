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
  const [collapsed,setCollapsed]=useState(false);

  const sections: NavSection[] = useMemo(() => [
    {
      label: 'ภาพรวม',
      items: [
        { workspace: 'dashboard', path: '/admin', label: 'Dashboard', detail: 'Dashboard Overview', icon: LayoutDashboard },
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
        { workspace: 'admin', path: '/admin/settings/pricing', label: 'ค่าตั๋ว/วีซ่า/FX', detail: 'Flight · LAND · Visa · Margin', icon: Settings2, adminOnly: true },
        { workspace: 'admin', path: '/admin/settings/packages', label: 'โปรแกรมทัวร์', detail: 'Package · LAND Rate', icon: PackageOpen, adminOnly: true },
        { workspace: 'tracking', path: '/admin/customers', label: 'Customer Journey', detail: 'รายละเอียด / Workflow เดิม', icon: ClipboardList },
        { workspace: 'tourProgram', path: '/admin/tour-programs', label: 'จัดโปรแกรมทัวร์', detail: 'Itinerary · Flight · Festival', icon: CalendarRange },
        { workspace: 'admin', path: '/admin/settings', label: 'รายงานยอดขาย', detail: 'Sales · Cost · Profit', icon: BarChart3, adminOnly: true },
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
        { workspace: 'admin', path: '/admin/settings/company', label: 'บริษัท & ธนาคาร', detail: 'Logo · Bank · VAT', icon: Building2, adminOnly: true },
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

  return <div className={`unified-backoffice-shell unified-backoffice-shell--single-nav bo-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
    <style>{"\n.bo-shell {--bo-paper:#fbf8f3;--bo-surface:#fffdf9;--bo-ink:#3b332a;--bo-muted:#82776b;--bo-line:#e6dccd;--bo-brown:#59483b;--bo-gold:#b58a49;--sidebar-w:292px;background:var(--bo-paper);color:var(--bo-ink);width:100%;overflow-x:clip;font-family:Prompt,\"Leelawadee UI\",Arial,sans-serif;}\n.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell>.bo-sidebar.unified-sidebar{width:292px!important;box-sizing:border-box;}.bo-shell .bo-sidebar{position:fixed;inset:0 auto 0 0;width:var(--sidebar-w);display:flex;flex-direction:column;padding:24px 19px 18px;background:linear-gradient(145deg,#393228,#302920)!important;color:#fff;z-index:90;overflow:hidden;box-shadow:none;}\n.bo-shell .unified-sidebar-brand{padding:4px 8px 18px;min-height:66px}\n.bo-shell .unified-sidebar-caption{margin:0 0 12px;padding:13px 16px;border:1px solid #ffffff15;background:#ffffff08;border-radius:14px}\n.bo-shell .unified-sidebar-caption span{color:#dfc27a;font-size:11px;letter-spacing:.13em;font-weight:600}\n.bo-shell .unified-sidebar-caption strong{color:#fff;font-size:18px;line-height:1.35}\n.bo-shell .unified-sidebar-nav{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:#7a6b51 transparent;padding-right:8px}\n.bo-shell .unified-flat-section{padding:0 0 12px;margin:0 0 9px;border-bottom:1px solid #ffffff0c}\n.bo-shell .unified-flat-section-title{padding:0 8px 8px;font-size:11px;letter-spacing:.07em;color:#b0a392;font-weight:500}\n.bo-shell .unified-flat-section-items{display:grid;gap:4px}\n.bo-shell .unified-flat-section-items button{display:flex;align-items:center;gap:12px;width:100%;min-height:51px;padding:8px 9px;border:1px solid transparent;border-radius:12px;background:transparent;color:#ded7ca;text-align:left;box-shadow:none}\n.bo-shell .unified-flat-section-items button i{width:34px;height:34px;display:grid;place-items:center;flex:none;border-radius:10px;background:#ffffff0d;color:#d9c6a1}\n.bo-shell .unified-flat-section-items button i svg{width:17px;height:17px}\n.bo-shell .unified-flat-section-items button span strong{font-size:13px;font-weight:500;color:inherit}\n.bo-shell .unified-flat-section-items button.active{background:#f3e5c3!important;color:#4a3b2c!important;border-color:#d6b978;box-shadow:inset 4px 0 #c9a35d}\n.bo-shell .unified-flat-section-items button.active i{background:#fff9e8;color:#927340}\n.bo-shell .unified-sidebar-footer{margin-top:auto;padding-top:12px;border-top:1px solid #ffffff0d}\n.bo-shell .unified-sidebar-footer a,.bo-shell .unified-sidebar-user{background:#ffffff0a;color:#e8dfd0;border-radius:10px;padding:10px}\n.bo-shell .unified-sidebar-user i{background:#d4b66b;color:#46351d}\n.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell>.bo-workspace.unified-workspace{display:block;width:calc(100% - var(--sidebar-w))!important;max-width:none!important;min-width:0;margin-left:var(--sidebar-w)!important;padding-left:0!important;min-height:100vh;background:var(--bo-paper);box-sizing:border-box}\n.bo-shell .bo-topbar{display:flex;align-items:center;justify-content:space-between;height:56px;background:var(--bo-surface);border-bottom:1px solid var(--bo-line);padding:0 20px}\n.bo-shell .bo-topbar-actions{display:flex;align-items:center;gap:12px;font-size:13px}\n.bo-shell .bo-sidebar-toggle{display:grid;place-items:center;width:32px;height:32px;background:var(--bo-surface);border:1px solid var(--bo-line);border-radius:6px;color:var(--bo-ink)}\n.bo-shell .bo-workspace-content{min-width:0;background:var(--bo-paper);overflow-x:clip}\n.bo-shell .unified-mobile-topbar{display:none!important}\n.bo-shell.sidebar-collapsed{--sidebar-w:0px}\n.bo-shell.sidebar-collapsed .bo-sidebar{transform:translateX(-105%);visibility:hidden}\n.bo-shell .bo-list-page{padding:24px 34px 40px;max-width:1280px;margin:0 auto;color:var(--bo-ink)}\n.bo-shell .bo-page-header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:16px}\n.bo-shell .bo-page-title{font-size:24px;line-height:1.3;font-weight:500;margin:0;color:var(--bo-ink)}\n.bo-shell .bo-page-header-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n.bo-shell .bo-primary-btn,.bo-shell .bo-secondary-btn{display:inline-flex;align-items:center;gap:8px;padding:11px 16px;border-radius:12px;font-size:13px;font-weight:500;min-height:42px;cursor:pointer}\n.bo-shell .bo-primary-btn{background:#59483b;color:white;border:1px solid #59483b}\n.bo-shell .bo-secondary-btn{background:#edf7f0;color:#315f50;border:1px solid #c7dfd4}\n.bo-shell .bo-section-card{background:var(--bo-surface);border:1px solid var(--bo-line);border-radius:8px;box-shadow:0 10px 30px rgba(70,53,33,.07);padding:16px 24px;min-width:0}\n.bo-shell .bo-list-card-toolbar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:12px}\n.bo-shell .bo-search{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--bo-line);border-radius:12px;padding:8px 12px;flex:1;min-width:180px;max-width:400px}\n.bo-shell .bo-search input{background:transparent;border:0;outline:0;width:100%;min-width:0;font-size:13px;padding:0;box-shadow:none;height:22px;min-height:0;line-height:22px}\n.bo-shell .bo-search svg{width:16px;height:16px;flex:none}\n.bo-shell .bo-filter-chips{display:flex;flex-wrap:wrap;gap:8px}\n.bo-shell .bo-filter-chips button{border:1px solid var(--bo-line);background:#fff;border-radius:999px;padding:8px 12px;font-size:12px;color:var(--bo-muted);min-height:0}\n.bo-shell .bo-filter-chips button.active{background:#f3ecdf;border-color:#b9dcc8;color:#59483b}\n.bo-shell .bo-table-wrap{overflow-x:auto;max-width:100%}\n.bo-shell .bo-table{border-collapse:collapse;width:100%;min-width:650px;font-size:13px}\n.bo-shell .bo-table th{text-align:left;padding:8px 12px;background:#f5f8f6;color:var(--bo-muted);font-size:11px;font-weight:500;border-bottom:1px solid var(--bo-line);white-space:nowrap}\n.bo-shell .bo-table td{padding:9px 12px;border-bottom:1px solid #eef2ef;vertical-align:middle;color:var(--bo-ink);font-size:13px}\n.bo-shell .bo-table td:last-child{white-space:nowrap}.bo-shell .bo-table tr.clickable{cursor:pointer}\n.bo-shell .bo-table tr.clickable:hover,.bo-shell .bo-table tr.clickable:focus{background:#f7fbf9}\n.bo-shell .bo-mono{font-family:ui-monospace,Consolas,monospace;font-size:12px;font-weight:500}\n.bo-shell .bo-truncate{display:block;max-width:220px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\n.bo-shell .bo-tag{display:inline-block;padding:6px 12px;border-radius:999px;border:1px solid #e5ded3;background:#f5f1e9;color:#716352;font-size:12px;white-space:nowrap}\n.bo-shell .bo-tag.green{color:#0b7455;background:#def4e9;border-color:#b9dcc8}\n.bo-shell .bo-tag.blue{color:#235f8a;background:#e8f3fc;border-color:#b8d9f0}\n.bo-shell .bo-tag.red{color:#b33a34;background:#fde8e7;border-color:#f5c2c0}\n.bo-shell .bo-tag.violet{color:#744ba1;background:#f0e8fa;border-color:#dbc8ef}\n.bo-shell .bo-pagination{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:12px;font-size:12px;color:var(--bo-muted)}\n.bo-shell .bo-pagination button{padding:7px 12px;margin:0 4px;border:1px solid var(--bo-line);background:#fff;border-radius:8px}\n@media(max-width:860px){.bo-shell,.bo-shell.sidebar-collapsed{--sidebar-w:0px}.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell>.bo-sidebar.unified-sidebar{width:min(310px,88vw)!important;transform:translateX(-105%);visibility:hidden}.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell>.bo-sidebar.unified-sidebar.open{transform:translateX(0);visibility:visible}.bo-shell .bo-workspace{padding-left:0}.bo-shell .bo-list-page{padding:16px 12px}.bo-shell .bo-section-card{padding:12px}.bo-shell .bo-search{max-width:none}.bo-shell .bo-page-title{font-size:21px}}\n"}</style>
    <style>{"\n.bo-shell .bo-sidebar-wordmark{display:flex;align-items:center;gap:12px;min-width:0;color:#d9b36c}\n.bo-shell .bo-sidebar-wordmark svg{width:42px;height:42px;flex:none}\n.bo-shell .bo-sidebar-wordmark strong{display:block;color:#fffdf9;font-size:18px;font-weight:600;letter-spacing:.04em;white-space:nowrap}\n.bo-shell .bo-sidebar-wordmark span{display:block;font-size:11px;font-weight:500;letter-spacing:.16em;color:#c4b9a7}\n.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell{display:block!important;min-width:0;max-width:100%;overflow-x:clip}\n.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell>.bo-workspace.unified-workspace{flex:none!important;float:none!important}\n.bo-shell .bo-workspace-content{width:100%;max-width:100%;min-height:calc(100vh - 56px)}\n.bo-shell .bo-list-page{max-width:none;width:100%;box-sizing:border-box}\n.bo-shell .bo-table td .bo-tag{vertical-align:middle}\n.bo-shell .bo-table td:has(>.bo-tag + .bo-tag){white-space:nowrap}\n.bo-shell .bo-sidebar-toggle{flex-shrink:0}\n@media(min-width:861px){.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell:not(.sidebar-collapsed)>.bo-sidebar.unified-sidebar{transform:none!important;visibility:visible!important}.bo-shell .unified-sidebar-close{display:none!important}.bo-shell .unified-sidebar-overlay{display:none!important}}\n@media(max-width:860px){.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell>.bo-sidebar.unified-sidebar{transform:translateX(-105%)!important;visibility:hidden!important}.unified-backoffice-shell.unified-backoffice-shell--single-nav.bo-shell>.bo-sidebar.unified-sidebar.open{transform:translateX(0)!important;visibility:visible!important}.bo-shell .unified-sidebar-overlay{display:block!important;position:fixed;inset:0;z-index:80;border:0;background:#251e1770}.bo-shell .unified-sidebar-close{display:grid!important;place-items:center}.bo-shell .bo-workspace{min-width:0}.bo-shell .bo-table-wrap{overflow-x:auto;overscroll-behavior-x:contain}.bo-shell .bo-table td{font-size:12px}.bo-shell .bo-list-page{padding:16px 12px}.bo-shell .bo-page-header-actions{max-width:100%}}\n"}</style>
    <aside className={`unified-sidebar unified-sidebar--flat bo-sidebar ${open ? 'open' : ''}`}>
      <div className="unified-sidebar-brand">
        <div className="bo-sidebar-wordmark" aria-label="Bhutan Center OMG Experience"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M7 14c12 7 18 16 25 17 9 2 19-2 25 6-9 9-20 8-28 1C20 30 13 24 7 14Z" fill="currentColor" opacity=".96"/><path d="M18 38c10-6 21-4 30 4-8 7-18 8-30-4Z" fill="currentColor" opacity=".72"/><circle cx="49" cy="35" r="1.8" fill="white"/></svg><div><strong>BHUTAN CENTER</strong><span>OMG EXPERIENCE</span></div></div>
        <button className="unified-sidebar-close" onClick={() => setOpen(false)} aria-label="ปิดเมนู"><X/></button>
      </div>

      <div className="unified-sidebar-caption unified-sidebar-caption--compact">
        <span>BHUTAN CENTER</span>
        <strong>Back Office</strong>
        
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
                <span><strong>{item.label}</strong></span>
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

    <section className="unified-workspace bo-workspace">
      <header className="bo-topbar"><div className="bo-topbar-actions"><button type="button" className="bo-sidebar-toggle" onClick={()=>window.innerWidth<=860?setOpen(v=>!v):setCollapsed(v=>!v)} aria-label="เปิด/ปิดเมนู"><Menu size={16}/></button><span>Admin / <strong>{activeItem?.label || "Dashboard"}</strong></span></div><span title="STAGING" style={{fontSize:11,color:"#82776b"}}>STAGING</span></header>
      <header className="unified-mobile-topbar">
        <button onClick={() => setOpen(true)} aria-label="เปิดเมนู"><Menu/></button>
        <div><small>{activeItem?.detail || 'BACK OFFICE'}</small><strong>{activeItem?.label || 'ภาพรวมระบบ'}</strong></div>
        <span>{currentUser.name?.[0]?.toUpperCase() || 'U'}</span>
      </header>
      <div className="unified-workspace-content bo-workspace-content">{children}</div>
    </section>
  </div>;
}
