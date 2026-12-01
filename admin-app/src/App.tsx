import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { database } from './db/database';
import { fetchProfile, isSupabaseConfigured, supabaseAuth } from './lib/supabase';
import { CreateSystemUserInput, CustomerTracking, GlobalSettings, Hotel, PaymentInvoice, PaymentTransaction, QuotationRecord, TourAttraction, TourFestival, TourPackage, TourProgram, User } from './types';
import { Login } from './components/Login';
import { FrontOffice, QuotationPreview } from './components/FrontOffice';
import { Admin } from './components/Admin';
import { CustomerTrackingWorkspace, SavedReceiptPreview } from './components/CustomerTracking';
import { ToastItem, ToastStack, Modal } from './components/Ui';
import { useI18n } from './i18n';
import { LOGO_CACHE_KEY } from './components/Brand';
import { UnifiedDashboard } from './components/UnifiedDashboard';
import { GrowthWorkspace } from './components/GrowthWorkspace';
import { UnifiedBackOfficeShell, Workspace } from './components/UnifiedBackOfficeShell';
import { TourProgramBuilder } from './components/TourProgramBuilder';


const WORKSPACE_PATHS: Record<Workspace, string> = {
  dashboard: '/admin',
  front: '/admin/pricing',
  tracking: '/admin/customers',
  tourProgram: '/admin/tour-programs',
  growth: '/admin/marketing',
  admin: '/admin/settings',
};

function workspaceFromPath(pathname: string): Workspace {
  const path = pathname.replace(/\/+$/, '') || '/admin';
  if (path.startsWith('/admin/pricing')) return 'front';
  if (path.startsWith('/admin/customers')) return 'tracking';
  if (path.startsWith('/admin/tour-programs')) return 'tourProgram';
  if (path.startsWith('/admin/marketing')) return 'growth';
  if (path.startsWith('/admin/settings')) return 'admin';
  return 'dashboard';
}


type ReviewRow = { id: string; ref: string; customer: string; detail: string; date: string; status: string; amount?: number; trackingId?: string; invoiceId?: string; quotationId?: string; receiptPaymentId?: string };
function ReviewHub({initialTab,trackings, invoices, payments, quotations, onOpen, onRefresh}: {initialTab: string; trackings: CustomerTracking[]; invoices: PaymentInvoice[]; payments: PaymentTransaction[]; quotations: QuotationRecord[]; onOpen: (row: ReviewRow) => void; onRefresh: () => void}) {
  const [tab,setTab] = useState(initialTab);
  const [q,setQ] = useState('');
  const [filter,setFilter] = useState('all');
  const [page,setPage] = useState(1);
  const byId = new Map(trackings.map(t => [t.id,t]));
  const groups: Record<string,ReviewRow[]> = {
    quotations: quotations.map(t=>({id:t.id,ref:t.quotationNo,customer:t.customerName,detail:t.packageName,date:t.travelDate,status:t.status,amount:t.totalAmount,trackingId:t.convertedTrackingId,quotationId:t.id})),
    bookings: trackings.map(t=>({id:t.id,ref:t.sourceQuotationNo || t.id,customer:t.customerName,detail:t.packageName+' · '+t.passengerCount+' pax',date:t.travelStartDate,status:t.status,amount:t.grandTotalAmount ?? t.totalAmount,trackingId:t.id})),
    invoices: invoices.map(t=>({id:t.id,ref:t.invoiceNo,customer:byId.get(t.trackingId)?.customerName || '—',detail:t.title || 'Invoice '+t.sequenceNumber,date:t.issueDate,status:t.status,amount:t.amount,trackingId:t.trackingId,invoiceId:t.id})),
    payments: payments.map(t=>({id:t.id,ref:t.reference || t.id,customer:byId.get(t.trackingId)?.customerName || '—',detail:({ticket_deposit:'ค่าตั๋ว / งวด 1',package_balance:'ค่าแพ็กเกจ / งวด 2',full_payment:'ชำระเต็มจำนวน',supplemental:'ชำระรายการเพิ่มเติม',refund:'คืนเงิน',other:'อื่น ๆ'} as Record<string,string>)[t.type] || t.type,date:t.paidAt,status:t.paymentConfirmation?.destination || 'unverified',amount:t.amount,trackingId:t.trackingId})),
    receipts: payments.flatMap(t=>{const v=t.paymentConfirmation?.acknowledgement;return v?[{id:t.id,ref:v.number,customer:v.customerName,detail:v.packageName,date:v.issuedAt,status:'issued',amount:v.amount,trackingId:t.trackingId,receiptPaymentId:t.id}]:[]}),
  };
  const tabs=[['quotations','Quotations · ใบเสนอราคา'],['bookings','Bookings · ลูกค้า'],['invoices','Invoices · ใบแจ้งหนี้'],['payments','Payments · รับชำระ'],['receipts','Receipts · ใบเสร็จ']];
  const rows=groups[tab] || [];
  const statuses=Array.from(new Set(rows.map(t=>t.status)));
  const filtered=rows.filter(t=>(filter==='all'||t.status===filter)&&[t.ref,t.customer,t.detail,t.date].join(' ').toLowerCase().includes(q.trim().toLowerCase())).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  const pages=Math.max(1,Math.ceil(filtered.length/20)), activePage=Math.min(page,pages);
  const labels:Record<string,string>={new:'ลูกค้าใหม่',following:'ติดตาม',quote_sent:'เสนอราคาแล้ว',won:'ยืนยันจอง',lost:'ยกเลิก',completed:'ปิดงาน',pending:'รอดำเนินการ',invoiced:'ออกใบแจ้งหนี้แล้ว',paid:'ชำระแล้ว',overdue:'เกินกำหนด',cancelled:'ยกเลิก',sent:'ส่งแล้ว',confirmed:'ยืนยันแล้ว',converted:'สร้าง Booking แล้ว',issued:'ออกใบเสร็จแล้ว',owner_transfer:'บัญชีผู้รับเงิน',company_transfer:'บัญชีบริษัท',card_or_other:'บัตร / อื่น ๆ',unverified:'ยังไม่ยืนยันบัญชี'};
  const button={border:'1px solid #dce4df',borderRadius:8,padding:'8px 12px',background:'#fff',color:'#183c31',cursor:'pointer'};
  return <section style={{padding:'clamp(12px, 3vw, 28px)',maxWidth:1440,margin:'0 auto',color:'#233a32'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',marginBottom:20}}><div><small style={{color:'#6b8279'}}>BACK OFFICE / OPERATIONS</small><h1 style={{fontSize:26,margin:'4px 0'}}>ศูนย์จัดการงานและเอกสาร</h1><p style={{margin:0}}>ข้อมูลจากระบบที่เชื่อมต่อ · โหมดตรวจสอบแบบอ่านอย่างเดียว</p></div><button style={button} onClick={onRefresh}>รีเฟรชข้อมูล</button></header>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,marginBottom:18}}>
    {tabs.map(([k,label])=><button key={k} onClick={()=>{setTab(k);setPage(1);setQ('');setFilter('all')}} style={{...button,textAlign:'left',padding:16,background:tab===k?'#e1f0e8':'#fff',borderColor:tab===k?'#42866a':'#dce4df'}}><small>{label}</small><div style={{fontSize:26,fontWeight:700}}>{groups[k].length.toLocaleString('th-TH')}</div></button>)}
    </div>
    <section style={{background:'#fff',border:'1px solid #dce4df',borderRadius:12,padding:16,minWidth:0}}>
      <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center',marginBottom:14}}><input aria-label="ค้นหา" placeholder="ค้นหาเลขที่เอกสาร ลูกค้า โปรแกรม..." value={q} onChange={e=>{setQ(e.target.value);setPage(1)}} style={{...button,flex:'1 1 210px',minWidth:0}}/><select aria-label="สถานะ" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1)}} style={button}><option value="all">ทุกสถานะ</option>{statuses.map(v=><option key={v} value={v}>{labels[v]||v}</option>)}</select><small>{filtered.length} รายการ</small></div>
      <div style={{overflowX:'auto',maxWidth:'100%'}}><table style={{width:'100%',minWidth:760,borderCollapse:'collapse',fontSize:13}}><thead><tr style={{background:'#f3f6f4',textAlign:'left'}}>{['เลขอ้างอิง','ลูกค้า','รายละเอียด','วันที่','ยอด (บาท)','สถานะ','เปิด'].map(h=><th key={h} style={{padding:12,whiteSpace:'nowrap'}}>{h}</th>)}</tr></thead><tbody>
      {filtered.slice((activePage-1)*20,activePage*20).map(t=><tr key={t.id} style={{borderBottom:'1px solid #e8eeea'}}><td style={{padding:12,fontWeight:700}}>{t.ref}</td><td style={{padding:12}}>{t.customer}</td><td style={{padding:12}}>{t.detail}</td><td style={{padding:12,whiteSpace:'nowrap'}}>{t.date?.slice(0,10)||'—'}</td><td style={{padding:12,textAlign:'right',whiteSpace:'nowrap'}}>{t.amount == null?'—':t.amount.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</td><td style={{padding:12}}><span style={{background:['paid','won','issued','confirmed'].includes(t.status)?'#e1f0e8': '#eef1f4',padding:'4px 8px',borderRadius:12,whiteSpace:'nowrap'}}>{labels[t.status]||t.status}</span></td><td style={{padding:12}}><button style={button} onClick={()=>onOpen(t)} disabled={!t.trackingId&&!t.quotationId&&!t.receiptPaymentId}>ดูรายละเอียด</button></td></tr>)}
      {!filtered.length&&<tr><td colSpan={7} style={{textAlign:'center',padding:32}}>ไม่พบรายการ</td></tr>}</tbody></table></div>
      <div style={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:12,marginTop:14}}><button style={button} disabled={activePage<=1} onClick={()=>setPage(activePage-1)}>ก่อนหน้า</button><span>{activePage} / {pages}</span><button style={button} disabled={activePage>=pages} onClick={()=>setPage(activePage+1)}>ถัดไป</button></div>
    </section>
  </section>;
}

export default function App() {
  const { t } = useI18n();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<GlobalSettings | null>(null);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [packages, setPackages] = useState<TourPackage[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [trackings, setTrackings] = useState<CustomerTracking[]>([]);
  const [invoices, setInvoices] = useState<PaymentInvoice[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [tourPrograms, setTourPrograms] = useState<TourProgram[]>([]);
  const [tourAttractions, setTourAttractions] = useState<TourAttraction[]>([]);
  const [tourFestivals, setTourFestivals] = useState<TourFestival[]>([]);
  const [workspace, setWorkspace] = useState<Workspace>(() => workspaceFromPath(typeof window !== 'undefined' ? window.location.pathname : '/admin'));
  const [currentPath, setCurrentPath] = useState(() => typeof window !== 'undefined' ? window.location.pathname : '/admin');
  const [loading, setLoading] = useState(true);
  const [reviewTarget,setReviewTarget] = useState<ReviewRow | null>(null);
  const [savedDocument,setSavedDocument] = useState<ReviewRow | null>(null);
  const archivedQuote = quotations.find(q=>q.id===savedDocument?.quotationId);
  const archivedReceipt = payments.find(p=>p.id===savedDocument?.receiptPaymentId)?.paymentConfirmation?.acknowledgement;
  const [reviewMode,setReviewMode] = useState(false);
  const moduleTab = currentPath.match(/^\/admin\/(quotations|bookings|invoices|payments|receipts)\/?$/)?.[1];
  const [loadError,setLoadError] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  function notify(message: string, kind: ToastItem['kind'] = 'success') {
    const id = `${Date.now()}_${Math.random()}`;
    setToasts((list) => [...list, { id, message, kind }]);
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 3600);
  }

  function navigateWorkspace(next: Workspace, targetPath?: string, historyMode: 'push' | 'replace' = 'push') {
    if (next === 'admin' && currentUser?.role !== 'admin') {
      next = 'dashboard';
      targetPath = WORKSPACE_PATHS.dashboard;
    }
    setWorkspace(next);
    if (typeof window === 'undefined') return;
    const target = targetPath || WORKSPACE_PATHS[next];
    if (window.location.pathname === target) {
      setCurrentPath(target);
      return;
    }
    const method = historyMode === 'replace' ? 'replaceState' : 'pushState';
    window.history[method]({ workspace: next }, '', target);
    setCurrentPath(target);
    window.dispatchEvent(new PopStateEvent('popstate', { state: { workspace: next } }));
  }

  useEffect(() => {
    function handlePopState() {
      const next = workspaceFromPath(window.location.pathname);
      setCurrentPath(window.location.pathname);
      if (next === 'admin' && currentUser?.role !== 'admin') {
        setWorkspace('dashboard');
        setCurrentPath(WORKSPACE_PATHS.dashboard);
        window.history.replaceState({ workspace: 'dashboard' }, '', WORKSPACE_PATHS.dashboard);
        return;
      }
      setWorkspace(next);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser?.role]);


  async function loadData(showLoading = true) {
    if (showLoading) setLoading(true);
    setLoadError('');
    try {
      if (!isSupabaseConfigured) throw new Error('Staging ต้องเชื่อมข้อมูล Supabase จริง ไม่อนุญาตข้อมูล Demo');
      const [nextSettings, nextHotels, nextPackages, nextUsers, nextTrackings, nextInvoices, nextPayments, nextQuotations, nextTourPrograms, nextTourAttractions, nextTourFestivals] = await Promise.all([
        database.getSettings(), database.getHotels().catch(() => []), database.getPackages(), database.getUsers(), database.getTrackings(), database.getInvoices(), database.getPaymentTransactions(), database.getQuotations(), database.getTourPrograms(), database.getTourAttractions(), database.getTourFestivals(),
      ]);
      setSettings(nextSettings);
      setHotels(nextHotels);
      setPackages(nextPackages);
      setUsers(nextUsers);
      setTrackings(nextTrackings);
      setInvoices(nextInvoices);
      setPayments(nextPayments);
      setQuotations(nextQuotations);
      setTourPrograms(nextTourPrograms);
      setTourAttractions(nextTourAttractions);
      setTourFestivals(nextTourFestivals);
    } catch (error: any) {
      setLoadError(error?.message || 'โหลดข้อมูลไม่สำเร็จ');
      notify(`${t('error')}: ${error?.message || 'Unknown error'}`, 'error');
    } finally { if (showLoading) setLoading(false); }
  }

  useEffect(() => {
    async function bootstrap() {
      try {
        if (isSupabaseConfigured) {
          const session = await supabaseAuth.getSession();
          if (session?.user) {
            const profile = await fetchProfile(session.user.id);
            const sessionUser: User = {
              id: profile.id,
              name: profile.name || session.user.email?.split('@')[0] || 'User',
              email: profile.email || session.user.email || '',
              role: profile.role,
              createdAt: profile.created_at,
            };
            setCurrentUser(sessionUser);
            const requested = workspaceFromPath(window.location.pathname);
            if (requested === 'admin' && sessionUser.role !== 'admin') {
              setWorkspace('dashboard');
              setCurrentPath(WORKSPACE_PATHS.dashboard);
              window.history.replaceState({ workspace: 'dashboard' }, '', WORKSPACE_PATHS.dashboard);
            } else {
              setWorkspace(requested);
              setCurrentPath(window.location.pathname);
              window.history.replaceState({ workspace: requested }, '', window.location.pathname);
            }
            await loadData(false);
          }
        } else {
          await loadData(false);
        }
      } catch (error: any) {
        notify(error?.message || t('error'), 'error');
      } finally { setLoading(false); }
    }
    bootstrap();
  }, []);

  useEffect(() => {
    if (!settings) return;
    if (settings.logoUrl) window.localStorage.setItem(LOGO_CACHE_KEY, settings.logoUrl);
    else window.localStorage.removeItem(LOGO_CACHE_KEY);
  }, [settings?.logoUrl]);

  async function loginSuccess(user: User) {
    setCurrentUser(user);
    if (false && !users.some((item) => item.id === user.id)) {
      try { await database.saveUser(user); } catch { /* profile already exists in most cases */ }
    }
    await loadData(false);
    const requested = workspaceFromPath(window.location.pathname);
    const allowed = requested === 'admin' && user.role !== 'admin' ? 'dashboard' : requested;
    const allowedPath = allowed === requested ? window.location.pathname : WORKSPACE_PATHS.dashboard;
    setWorkspace(allowed);
    setCurrentPath(allowedPath);
    window.history.replaceState({ workspace: allowed }, '', allowedPath);
  }

  async function logout() {
    await supabaseAuth.signOut();
    setCurrentUser(null);
    setWorkspace('dashboard');
    setCurrentPath('/admin');
    if (typeof window !== 'undefined') window.history.replaceState({}, '', '/admin');
  }

  async function run(_action: () => Promise<void>, _success = t('saved')) {
    const error = new Error('STAGING: ไม่อนุญาตให้บันทึกข้อมูลจริง');
    notify(error.message, 'error');
    throw error;

  }

  const refresh = async () => { await loadData(false); notify(t('refreshDone')); };
  const saveSettings = async (value: GlobalSettings) => run(async () => { await database.saveSettings(value); setSettings(await database.getSettings()); });
  const uploadLogo = async (file: File): Promise<string> => {
    try {
      if (!settings) throw new Error('ไม่พบข้อมูลการตั้งค่า');
      const url = await database.uploadBrandLogo(file);
      const next = { ...settings, logoUrl: url };
      await database.saveSettings(next);
      setSettings(next);
      window.localStorage.setItem(LOGO_CACHE_KEY, url);
      notify('อัปเดตโลโก้เรียบร้อยแล้ว');
      return url;
    } catch (error: any) {
      notify(`${t('error')}: ${error?.message || 'อัปโหลดโลโก้ไม่สำเร็จ'}`, 'error');
      throw error;
    }
  };
  const resetLogo = async (): Promise<void> => {
    try {
      if (!settings) return;
      await database.deleteBrandLogo();
      const next = { ...settings, logoUrl: '' };
      await database.saveSettings(next);
      setSettings(next);
      window.localStorage.removeItem(LOGO_CACHE_KEY);
      notify('เปลี่ยนกลับเป็นโลโก้เริ่มต้นแล้ว');
    } catch (error: any) {
      notify(`${t('error')}: ${error?.message || 'รีเซ็ตโลโก้ไม่สำเร็จ'}`, 'error');
      throw error;
    }
  };

  const saveHotel = async (value: Hotel) => run(async () => { await database.saveHotel(value); setHotels(await database.getHotels()); });
  const deleteHotel = async (id: string) => run(async () => { await database.deleteHotel(id); setHotels(await database.getHotels()); }, t('deleted'));
  const savePackage = async (value: TourPackage) => run(async () => { await database.savePackage(value); setPackages(await database.getPackages()); });
  const deletePackage = async (id: string) => run(async () => { await database.deletePackage(id); setPackages(await database.getPackages()); }, t('deleted'));
  const createUser = async (value: CreateSystemUserInput): Promise<User> => {
    let created!: User;
    await run(async () => { created = await database.createUser(value); setUsers(await database.getUsers()); }, 'เพิ่มผู้ใช้งานเรียบร้อยแล้ว');
    return created;
  };
  const saveUser = async (value: User) => run(async () => { await database.saveUser(value); setUsers(await database.getUsers()); });
  const deleteUser = async (id: string) => run(async () => { await database.deleteUser(id); setUsers(await database.getUsers()); }, t('deleted'));
  const saveTracking = async (value: CustomerTracking) => run(async () => { await database.saveTracking(value); setTrackings(await database.getTrackings()); });
  const saveQuotation = async (value: QuotationRecord) => run(async () => { await database.saveQuotation(value); setQuotations(await database.getQuotations()); }, 'บันทึกใบเสนอราคาเรียบร้อยแล้ว');
  const deleteQuotation = async (id: string) => run(async () => { await database.deleteQuotation(id); setQuotations(await database.getQuotations()); }, t('deleted'));
  const saveTourProgram = async (value: TourProgram) => run(async () => { await database.saveTourProgram(value); setTourPrograms(await database.getTourPrograms()); }, 'บันทึกโปรแกรมทัวร์เรียบร้อยแล้ว');
  const saveTourAttraction = async (value: TourAttraction) => run(async () => { await database.saveTourAttraction(value); setTourAttractions(await database.getTourAttractions()); }, 'บันทึกสถานที่เรียบร้อยแล้ว');
  const deleteTourAttraction = async (id: string) => run(async () => { await database.deleteTourAttraction(id); setTourAttractions(await database.getTourAttractions()); }, t('deleted'));
  const saveTourFestival = async (value: TourFestival) => run(async () => { await database.saveTourFestival(value); setTourFestivals(await database.getTourFestivals()); }, 'บันทึกเทศกาลเรียบร้อยแล้ว');
  const deleteTourFestival = async (id: string) => run(async () => { await database.deleteTourFestival(id); setTourFestivals(await database.getTourFestivals()); }, t('deleted'));
  const deleteTourProgram = async (id: string) => run(async () => { await database.deleteTourProgram(id); setTourPrograms(await database.getTourPrograms()); }, t('deleted'));
  const deleteTracking = async (id: string) => run(async () => { await database.deleteTracking(id); setTrackings(await database.getTrackings()); setInvoices(await database.getInvoices()); setPayments(await database.getPaymentTransactions()); }, t('deleted'));
  const saveInvoice = async (value: PaymentInvoice) => run(async () => { await database.saveInvoice(value); setInvoices(await database.getInvoices()); });
  const deleteInvoice = async (id: string) => run(async () => { await database.deleteInvoice(id); setInvoices(await database.getInvoices()); }, t('deleted'));
  const savePayment = async (value: PaymentTransaction) => run(async () => { await database.savePaymentTransaction(value); setPayments(await database.getPaymentTransactions()); });
  const deletePayment = async (id: string) => run(async () => { await database.deletePaymentTransaction(id); setPayments(await database.getPaymentTransactions()); }, t('deleted'));
  const uploadPaymentSlip = async (trackingId: string, paymentId: string, file: File) => {
    try { throw new Error('STAGING: ไม่อนุญาตอัปโหลดสลิป'); }
    catch (error: any) { notify(`${t('error')}: ${error?.message || 'อัปโหลดสลิปไม่สำเร็จ'}`, 'error'); throw error; }
  };
  const getPaymentSlipUrl = async (path: string) => {
    try { return await database.getPaymentSlipUrl(path); }
    catch (error: any) { notify(`${t('error')}: ${error?.message || 'เปิดสลิปไม่สำเร็จ'}`, 'error'); throw error; }
  };
  const deletePaymentSlip = async (path: string) => {
    try { throw new Error('STAGING: ไม่อนุญาตลบสลิป'); }
    catch (error: any) { notify(`${t('error')}: ${error?.message || 'ลบสลิปไม่สำเร็จ'}`, 'error'); throw error; }
  };

  if (!isSupabaseConfigured) return <div style={{padding:32}}>STAGING — ไม่พบการตั้งค่าฐานข้อมูลจริง จึงไม่เปิดข้อมูล Demo</div>;
  if (loadError) return <div style={{padding:32}}><h2>STAGING — โหลดข้อมูลไม่สำเร็จ</h2><p>{loadError}</p><button onClick={()=>void loadData()}>ลองอีกครั้ง</button></div>;
  if (loading || (currentUser && !settings)) {
    return <div className="app-loading"><RefreshCw/><strong>{t('loading')}</strong><span>Bhutan Center Pricing</span></div>;
  }

  return <>
    {!currentUser && <Login users={users} onSuccess={loginSuccess}/>} 
    {currentUser && settings && <UnifiedBackOfficeShell currentUser={currentUser} settings={settings} workspace={workspace} currentPath={currentPath} onNavigate={(next, path) => {setReviewTarget(null);setReviewMode(false);navigateWorkspace(next,path)}} onLogout={logout}>
      <div style={{padding:'10px 18px',background:'#fff2ce',color:'#654c15',fontWeight:700,display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}>STAGING 2.0 — อ่านข้อมูลจริง / ไม่บันทึกข้อมูล <button onClick={()=>{setReviewTarget(null);setReviewMode(true);navigateWorkspace('dashboard','/admin/bookings')}}>ศูนย์เอกสาร</button><button onClick={()=>{setReviewMode(false);navigateWorkspace('dashboard')}}>Dashboard เดิม</button></div>
      {workspace === 'dashboard' && (reviewMode || moduleTab) && <ReviewHub key={moduleTab || 'all'} initialTab={moduleTab || 'bookings'} trackings={trackings} invoices={invoices} payments={payments} quotations={quotations} onRefresh={()=>void refresh()} onOpen={row=>{if(row.quotationId||row.receiptPaymentId){setSavedDocument(row);return;}setReviewTarget(row);navigateWorkspace('tracking')}}/>}
      {workspace === 'dashboard' && !reviewMode && !moduleTab && <UnifiedDashboard currentUser={currentUser} trackings={trackings} quotations={quotations} onOpenPricing={() => navigateWorkspace('front')} onOpenTracking={() => navigateWorkspace('tracking')} onOpenGrowth={() => navigateWorkspace('growth')} onOpenAdmin={() => navigateWorkspace('admin')} onLogout={logout}/>} 
      {workspace === 'front' && <FrontOffice settings={settings} packages={packages} currentUser={currentUser} onSaveQuotation={saveQuotation} onOpenDashboard={() => navigateWorkspace('dashboard')} onOpenTracking={() => navigateWorkspace('tracking')} onOpenAdmin={() => navigateWorkspace('admin')} onLogout={logout}/>} 
      {workspace === 'tourProgram' && <TourProgramBuilder currentUser={currentUser} trackings={trackings} programs={tourPrograms} attractions={tourAttractions} festivals={tourFestivals} onSave={saveTourProgram} onDelete={deleteTourProgram} onSaveAttraction={saveTourAttraction} onDeleteAttraction={deleteTourAttraction} onSaveFestival={saveTourFestival} onDeleteFestival={deleteTourFestival}/>} 
      {workspace === 'tracking' && <CustomerTrackingWorkspace key={reviewTarget?.id || 'tracking'} initialTrackingId={reviewTarget?.trackingId} initialInvoiceId={reviewTarget?.invoiceId} settings={settings} packages={packages} users={users} currentUser={currentUser} trackings={trackings} invoices={invoices} payments={payments} quotations={quotations} onSaveQuotation={saveQuotation} onDeleteQuotation={deleteQuotation} onBack={() => navigateWorkspace('dashboard')} onOpenAdmin={() => navigateWorkspace('admin')} onLogout={logout} onSaveTracking={saveTracking} onDeleteTracking={deleteTracking} onSaveInvoice={saveInvoice} onDeleteInvoice={deleteInvoice} onSavePayment={savePayment} onDeletePayment={deletePayment} onUploadPaymentSlip={uploadPaymentSlip} onGetPaymentSlipUrl={getPaymentSlipUrl} onDeletePaymentSlip={deletePaymentSlip}/>} 
      {false && workspace === 'admin' && currentUser.role === 'admin' && <Admin
        embedded settings={settings} hotels={hotels} packages={packages} users={users} trackings={trackings} invoices={invoices} payments={payments} currentUser={currentUser} mode={database.mode}
        onBack={() => navigateWorkspace('dashboard')} onOpenTracking={() => navigateWorkspace('tracking')} onLogout={logout} onRefresh={refresh}
        onSaveSettings={saveSettings} onUploadLogo={uploadLogo} onResetLogo={resetLogo} onSaveHotel={saveHotel} onDeleteHotel={deleteHotel}
        onSavePackage={savePackage} onDeletePackage={deletePackage} onCreateUser={createUser} onSaveUser={saveUser} onDeleteUser={deleteUser}
      />}
      {false && workspace === 'growth' && <GrowthWorkspace currentUser={currentUser} packages={packages} trackings={trackings} quotations={quotations} onBack={() => navigateWorkspace('dashboard')} onLogout={logout}/>}
      {(workspace === 'admin' || workspace === 'growth') && <section style={{padding:24}}><h2>โหมดตรวจสอบ Staging</h2><p>ปิดการตั้งค่าและการตลาดชั่วคราวเพื่อป้องกันการแก้ไขระบบจริงหรือส่งข้อความจริง</p></section>}
    </UnifiedBackOfficeShell>}
    {currentUser && settings && archivedQuote && <QuotationPreview open={true} onClose={()=>setSavedDocument(null)} result={archivedQuote.pricingResult} customer={{name:archivedQuote.customerName,phone:archivedQuote.phone,email:archivedQuote.email,invoiceAddress:archivedQuote.invoiceAddress,note:archivedQuote.note}} currentUser={{...currentUser,name:archivedQuote.createdByName || currentUser.name}} quotationNo={archivedQuote.quotationNo} issuedAt={archivedQuote.createdAt}/>}
    {currentUser && settings && archivedReceipt && <Modal open={true} title="ใบเสร็จรับเงิน / Receipt" onClose={()=>setSavedDocument(null)} wide><SavedReceiptPreview receipt={archivedReceipt} settings={settings} onClose={()=>setSavedDocument(null)}/></Modal>}
    <ToastStack items={toasts} onDismiss={(id) => setToasts((list) => list.filter((item) => item.id !== id))}/>
  </>;
}
