import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, Plus, FileText, Calculator, ClipboardList, Megaphone, Settings2, Globe2 } from 'lucide-react';
import { database } from './db/database';
import { fetchProfile, isSupabaseConfigured, supabaseAuth } from './lib/supabase';
import { ActualPaymentDestination, PaymentAcknowledgement, CreateSystemUserInput, CustomerTracking, GlobalSettings, Hotel, PaymentInvoice, PaymentTransaction, QuotationRecord, TourAttraction, TourFestival, TourPackage, TourProgram, User } from './types';
import { Login } from './components/Login';
import { FrontOffice, QuotationPreview } from './components/FrontOffice';
import { Admin } from './components/Admin';
import { CustomerTrackingWorkspace, SavedReceiptPreview, clearStagingTrackingDrafts, bookingFromQuotation, getJourneyStage, stageLabel, nextRecommendedAction, confirmActualPaymentDestination, preparePaymentAcknowledgement } from './components/CustomerTracking';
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
  tracking: '/admin/bookings',
  tourProgram: '/admin/tour-programs',
  growth: '/admin/marketing',
  admin: '/admin/settings',
};

function canonicalPath(path:string){return path.replace(/^\/admin\/customers\/?$/,'/admin/bookings');}
function workspaceFromPath(pathname: string): Workspace {
  const path = canonicalPath(pathname).replace(/\/+$/, '') || '/admin';
  if (path.startsWith('/admin/pricing') || path.startsWith('/admin/quotations/')) return 'front';
  if (path.startsWith('/admin/customers') || path.startsWith('/admin/bookings/') || path.startsWith('/admin/invoices/') || path.startsWith('/admin/payments/')) return 'tracking';
  if (path.startsWith('/admin/tour-programs')) return 'tourProgram';
  if (path.startsWith('/admin/marketing')) return 'growth';
  if (path.startsWith('/admin/settings')) return 'admin';
  return 'dashboard';
}



type ReviewRow = {id:string;ref:string;customer:string;detail:string;date:string;status:string;amount?:number;trackingId?:string;invoiceId?:string;quotationId?:string;receiptPaymentId?:string;bookingRef?:string;invoiceRef?:string;reference?:string;stage?:string;kind?:string;searchExtra?:string;nextAction?:string;due?:string;owner?:string;active?:boolean;endDate?:string;closed?:boolean;cancelled?:boolean;journey?:string};
const boLabels:Record<string,string>={new:'ลูกค้าใหม่',following:'กำลังติดตาม',quote_sent:'ส่ง QT แล้ว',won:'ยืนยันจอง',lost:'ยกเลิก',completed:'ปิดจบงาน',pending:'รอดำเนินการ',invoiced:'ออก Invoice แล้ว',paid:'ชำระแล้ว',overdue:'เกินกำหนด',cancelled:'ยกเลิก',sent:'ส่งแล้ว',confirmed:'ยืนยันแล้ว',converted:'แปลงเป็นการจอง',issued:'ออกใบเสร็จแล้ว',owner_transfer:'บัญชีผู้รับเงิน',company_transfer:'บัญชีบริษัท',card_or_other:'บัตร / อื่น ๆ',unverified:'ยังไม่ยืนยันบัญชี'};
const boColor:Record<string,string>={won:'green',paid:'green',confirmed:'green',converted:'green',sent:'blue',invoiced:'blue',quote_sent:'blue',lost:'red',cancelled:'red',overdue:'red',issued:'green'};
const boDate=(v:string)=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?v:d.toLocaleDateString('th-TH',{day:'numeric',month:'long',year:'numeric'});};
const boMoney=(v:number|undefined)=>v==null?'—':'฿'+v.toLocaleString('en-US',{maximumFractionDigits:2});
function BoTag({value,label,color}:{value:string;label?:string;color?:string}){return <span className={'bo-tag '+(color||boColor[value]||'')}>{label||boLabels[value]||value||'—'}</span>}

function InvoiceCustomerGroups({trackings,invoices,payments,onOpen}:{trackings:CustomerTracking[];invoices:PaymentInvoice[];payments:PaymentTransaction[];onOpen:(row:ReviewRow)=>void}){
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('outstanding');
 const [expanded,setExpanded]=useState<Record<string,boolean>>({});
 const byId=new Map(trackings.map(t=>[t.id,t]));
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const title=(i:PaymentInvoice)=>i.documentData?.kind==='ticket_added'?'Invoice 1 · ผู้เดินทางเพิ่ม':i.documentData?.agentVatMode==='service_split_invoice'?'Invoice '+i.sequenceNumber+' · ค่าบริการ / VAT':i.installment==='deposit'?'Invoice 1 · ค่าตั๋วเครื่องบิน':i.installment==='balance'?'Invoice 2 · ค่าแพ็กเกจ':i.installment==='full'?'Full Payment · ชำระเต็มจำนวน':'Invoice '+i.sequenceNumber+' · '+(i.title||'รายการเพิ่มเติม');
 const buckets=new Map<string,PaymentInvoice[]>();
 invoices.forEach(i=>{const key=i.trackingId||'orphan:'+i.id;const list=buckets.get(key)||[];list.push(i);buckets.set(key,list)});
 const groups=Array.from(buckets,([id,list])=>{
   const booking=byId.get(id);
   const tx=payments.filter(p=>p.trackingId===id);
   const docs=list.map(i=>{
     const live=i.status!=='cancelled';
     const linked=tx.filter(p=>p.invoiceId===i.id);
     const kind=i.installment==='deposit'?'ticket_deposit':i.installment==='balance'?'package_balance':i.installment==='full'?'full_payment':null;
     const eligible=list.filter(d=>d.installment===i.installment&&d.status!=='cancelled');
     const legacy=live&&kind&&eligible.length===1?tx.filter(p=>!p.invoiceId&&p.type===kind):[];
     const matched=[...linked,...legacy];
     const actual=matched.reduce((n,p)=>n+(p.type==='refund'?-Math.abs(p.amount):p.amount),0);
     const amount=Math.max(0,Number(i.amount)||0);
     const assumed=live&&matched.length===0&&i.status==='paid';
     const received=live?(assumed?amount:actual):0;
     const due=live?Math.max(0,amount-received):0;
     const status=!live?'cancelled':due<0.01?'paid':i.dueDate&&i.dueDate.slice(0,10)<today?'overdue':received>0?'partial':'invoiced';
     return {i,title:title(i),live,amount,received,due,status,assumed};
   }).sort((a,b)=>a.i.sequenceNumber-b.i.sequenceNumber||a.i.issueDate.localeCompare(b.i.issueDate));
   const unmatched=tx.filter(p=>!p.invoiceId&&!(p.type==='ticket_deposit'&&list.filter(i=>i.installment==='deposit'&&i.status!=='cancelled').length===1)&&!(p.type==='package_balance'&&list.filter(i=>i.installment==='balance'&&i.status!=='cancelled').length===1)&&!(p.type==='full_payment'&&list.filter(i=>i.installment==='full'&&i.status!=='cancelled').length===1));
   return {id,booking,docs,unmatched:unmatched.length,amount:docs.reduce((n,d)=>n+(d.live?d.amount:0),0),received:docs.reduce((n,d)=>n+d.received,0),due:docs.reduce((n,d)=>n+d.due,0),overdue:docs.some(d=>d.status==='overdue'),active:docs.some(d=>d.live),date:booking?.travelStartDate||'',name:booking?.customerName||'ไม่พบข้อมูลลูกค้าที่เชื่อมโยง'};
 });
 const selected=groups.filter(g=>{
   if(filter==='outstanding'&&(!g.active||g.due<0.01))return false;
   if(filter==='overdue'&&!g.overdue)return false;
   if(filter==='paid'&&(!g.active||g.due>=0.01))return false;
   if(filter==='cancelled'&&!g.docs.some(d=>!d.live))return false;
   return [g.name,g.booking?.sourceQuotationNo,g.booking?.flightPnr,g.booking?.phone,g.booking?.packageName,g.date,...g.docs.flatMap(d=>[d.i.invoiceNo,d.title])].join(' ').toLowerCase().includes(query.trim().toLowerCase());
 }).sort((a,b)=>Number(b.overdue)-Number(a.overdue)||(a.date||'9999').localeCompare(b.date||'9999')||a.name.localeCompare(b.name,'th'));
 const counts=[['outstanding','รอรับชำระ',groups.filter(g=>g.active&&g.due>=0.01).length],['overdue','เกินกำหนด',groups.filter(g=>g.overdue).length],['paid','ชำระครบตามใบแจ้งหนี้',groups.filter(g=>g.active&&g.due<0.01).length],['all','ทุก Booking',groups.length]];
 const money=(n:number)=>'฿'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 return <div className="bo-list-page"><style>{`
 .invoice-group-stack{display:grid;gap:14px}.invoice-customer-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;padding:16px 18px}.invoice-customer-name{font-size:17px;font-weight:600;color:#48382a;overflow-wrap:anywhere}.invoice-meta{font-size:12px;color:#82776b;margin-top:4px;line-height:1.6}.invoice-group-totals{display:flex;flex-wrap:wrap;gap:20px}.invoice-group-totals span{display:block;font-size:11px;color:#82776b}.invoice-group-totals strong{font-size:14px;white-space:nowrap}.invoice-doc-list{padding:0 14px 14px}.invoice-doc-row{display:grid;grid-template-columns:minmax(180px,1.6fr) minmax(90px,.8fr) minmax(90px,.8fr) minmax(90px,.8fr) minmax(115px,1fr) auto;gap:12px;align-items:center;padding:12px 8px;border-top:1px solid #e6dccd;font-size:12px}.invoice-doc-row .money-label{font-size:10px;color:#82776b;display:block}.invoice-doc-row .money-value{white-space:nowrap;font-weight:500}.invoice-doc-row button{justify-self:end}.invoice-customer-card{padding:0!important;overflow:hidden}.invoice-doc-row.cancelled{opacity:.65}.invoice-note{font-size:11px;color:#82776b;padding:0 18px 12px}.invoice-customer-head .ghost-button{min-height:32px;padding:5px 10px}@media(max-width:1000px){.invoice-doc-row{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.invoice-doc-row .invoice-doc-title{grid-column:1/-1}.invoice-doc-row button{grid-column:auto;justify-self:start}}@media(max-width:500px){.invoice-customer-head{padding:12px}.invoice-group-totals{gap:12px}.invoice-doc-row{grid-template-columns:repeat(2,minmax(0,1fr))}.invoice-doc-list{padding:0 8px 8px}.invoice-doc-row .money-value{white-space:normal}}
 `}</style><header className="bo-page-header"><div><h1 className="bo-page-title">ใบแจ้งหนี้ตามลูกค้า</h1><p style={{fontSize:13,color:'#82776b',margin:'6px 0 0'}}>แยกตาม Booking · เห็นเอกสารทุกงวดของทริปเดียวกัน</p></div></header>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:12,marginBottom:16}}>{counts.map(([key,label,n])=><button key={key} type="button" className="bo-section-card" style={{padding:'14px 16px',textAlign:'left',borderColor:filter===key?'#b18d51':undefined}} onClick={()=>setFilter(String(key))}><span style={{display:'block',fontSize:12,color:'#82776b'}}>{label}</span><strong style={{fontSize:24}}>{n}</strong><span style={{fontSize:11,color:'#82776b'}}> Booking</span></button>)}</div>
 <section className="bo-section-card" style={{marginBottom:14,padding:12}}><div className="bo-list-card-toolbar" style={{margin:0}}><label className="bo-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ค้นหาชื่อลูกค้า, PNR, โปรแกรม, เลข Invoice / QT"/></label><div className="bo-filter-chips">{[['outstanding','รอรับชำระ'],['overdue','เกินกำหนด'],['paid','ชำระครบ'],['cancelled','มีเอกสารยกเลิก'],['all','ทั้งหมด']].map(([key,label])=><button type="button" key={key} className={filter===key?'active':''} onClick={()=>setFilter(key)}>{label}</button>)}</div></div></section>
 <div className="invoice-group-stack">{selected.map(g=><section key={g.id} className="bo-section-card invoice-customer-card"><header className="invoice-customer-head"><div style={{minWidth:0,flex:'1 1 240px'}}><div className="invoice-customer-name">{g.name}</div><div className="invoice-meta">{g.booking?.packageName||'ไม่ระบุโปรแกรม'} · {g.date?boDate(g.date):'ไม่ระบุวันเดินทาง'}{g.booking?.sourceQuotationNo?' · '+g.booking.sourceQuotationNo:''}{g.booking?.flightPnr?' · PNR '+g.booking.flightPnr:''}</div><div className="invoice-meta">{g.docs.length} ใบ · {g.booking?.channel==='agent'?'Agent':g.booking?'Normal':'ไม่ทราบประเภท'}</div></div><div className="invoice-group-totals"><div><span>ยอดใบแจ้งหนี้ที่ไม่ยกเลิก</span><strong>{money(g.amount)}</strong></div><div><span>รับแล้วตามเอกสาร</span><strong style={{color:'#187052'}}>{money(g.received)}</strong></div><div><span>คงเหลือตามเอกสาร</span><strong style={{color:g.due>=0.01?'#a23e32':'#187052'}}>{money(g.due)}</strong></div></div><button type="button" className="ghost-button" aria-expanded={expanded[g.id]!==false} onClick={()=>setExpanded(v=>({...v,[g.id]:v[g.id]===false}))}>{expanded[g.id]===false?'แสดงเอกสาร':'ย่อเอกสาร'}</button></header>
 {expanded[g.id]!==false&&<div className="invoice-doc-list">{g.docs.filter(d=>filter==='cancelled'?!d.live:true).map(d=><div key={d.i.id} className={'invoice-doc-row '+(!d.live?'cancelled':'')}><div className="invoice-doc-title" style={{minWidth:0}}><strong style={{fontSize:13,overflowWrap:'anywhere'}}>{d.title}</strong><div className="invoice-meta" style={{overflowWrap:'anywhere'}}>{d.i.invoiceNo}{d.i.vatEnabled?' · VAT':''}</div></div><div><span className="money-label">ยอดเอกสาร</span><span className="money-value">{money(d.amount)}</span></div><div><span className="money-label">รับแล้ว</span><span className="money-value">{d.live?money(d.received):'—'}{d.assumed?' *':''}</span></div><div><span className="money-label">คงเหลือ</span><span className="money-value">{d.live?money(d.due):'—'}</span></div><div><BoTag value={d.status} label={d.status==='partial'?'ชำระบางส่วน':undefined}/><div className="invoice-meta">{d.i.dueDate?'ครบกำหนด '+boDate(d.i.dueDate):'ไม่ระบุกำหนด'}</div></div><button type="button" className="bo-primary-btn" style={{minHeight:32,padding:'7px 10px'}} disabled={!g.booking} onClick={()=>onOpen({id:d.i.id,ref:d.i.invoiceNo,customer:g.name,detail:d.title,date:d.i.issueDate,status:d.i.status,invoiceId:d.i.id,trackingId:g.id})}>เปิดใบแจ้งหนี้</button></div>)}</div>}
 {g.unmatched>0&&<div className="invoice-note">มีรายการรับชำระ/คืนเงิน {g.unmatched} รายการที่ยังไม่ได้เชื่อมกับใบแจ้งหนี้ กรุณาตรวจใน Booking ก่อนสรุปยอด</div>}{g.docs.some(d=>d.assumed)&&<div className="invoice-note">* อ้างอิงสถานะชำระแล้วของเอกสารเดิม ไม่พบรายการรับชำระที่เชื่อมโยง</div>}</section>)}
 {!selected.length&&<section className="bo-section-card" style={{textAlign:'center',padding:30}}>ไม่พบใบแจ้งหนี้ในหมวดนี้</section>}</div></div>;
}


function PaymentReviewCenter({trackings,invoices,payments,settings,currentUser,onSavePayment,onGetSlip,onOpenBooking,onOpenInvoice}:{trackings:CustomerTracking[];invoices:PaymentInvoice[];payments:PaymentTransaction[];settings:GlobalSettings;currentUser:User;onSavePayment:(p:PaymentTransaction)=>Promise<void>;onGetSlip:(path:string)=>Promise<string>;onOpenBooking:(id:string)=>void;onOpenInvoice:(id:string)=>void}){
 const {language}=useI18n();const th=language==='th';
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('pending'),[page,setPage]=useState(1);
 const [drafts,setDrafts]=useState<Record<string,ActualPaymentDestination|''>>({});
 const [busy,setBusy]=useState('');const lock=React.useRef(false);
 const [receipt,setReceipt]=useState<PaymentAcknowledgement|null>(null);
 const byId=new Map(trackings.map(t=>[t.id,t]));
 const invById=new Map(invoices.map(i=>[i.id,i]));
 const money=(v:number)=>'฿'+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const labels:Record<string,string>={ticket_deposit:'ค่าตั๋ว / Invoice 1',package_balance:'ค่าแพ็กเกจ / Invoice 2',full_payment:'Full Payment',supplemental:'รายการเพิ่มเติม',refund:'คืนเงิน',other:'อื่น ๆ'};
 const accounts:Record<string,string>={owner_transfer:'บัญชีเจ้านาย',company_transfer:'บัญชีบริษัท',card_or_other:'บัตร / ช่องทางอื่น'};
 const verified=(p:PaymentTransaction)=>Boolean(p.paymentConfirmation?.confirmedAt&&accounts[p.paymentConfirmation.destination]);
 const rows=payments.map(p=>{const booking=byId.get(p.trackingId);const kind=p.type==='ticket_deposit'?'deposit':p.type==='package_balance'?'balance':p.type==='full_payment'?'full':null;const candidates=kind?invoices.filter(i=>i.trackingId===p.trackingId&&i.installment===kind&&i.status!=='cancelled'):[];const linked=invById.get(p.invoiceId);const invoice=p.invoiceId?(linked?.trackingId===p.trackingId?linked:undefined):candidates.length===1?candidates[0]:undefined;const ack=p.paymentConfirmation?.acknowledgement;const canIssue=Boolean(booking&&p.type==='package_balance'&&p.amount>0&&p.paymentConfirmation?.destination==='owner_transfer'&&verified(p)&&p.paymentConfirmation.bankName&&p.paymentConfirmation.accountName&&p.paymentConfirmation.accountLast4&&!ack);return {p,booking,invoice,ack,canIssue,verified:verified(p)};});
 const matches=(r:typeof rows[number])=>[r.booking?.customerName,r.booking?.packageName,r.booking?.flightPnr,r.booking?.sourceQuotationNo,r.invoice?.invoiceNo,r.p.reference,r.p.note,r.p.slipFileName,r.ack?.number,labels[r.p.type],accounts[r.p.paymentConfirmation?.destination||'']].join(' ').toLowerCase().includes(query.trim().toLowerCase());
 const filtered=rows.filter(r=>matches(r)&&(filter==='pending'?!r.verified:filter==='receipt'?r.canIssue:filter==='verified'?r.verified:filter==='missing'?!r.p.slipPath:true)).sort((a,b)=>(b.p.paidAt||'').localeCompare(a.p.paidAt||'')||(b.p.createdAt||'').localeCompare(a.p.createdAt||''));
 const pages=Math.max(1,Math.ceil(filtered.length/15)),activePage=Math.min(page,pages);
 const counts=[['pending','รอยืนยันบัญชี',rows.filter(r=>!r.verified).length],['receipt','รอออกใบเสร็จ',rows.filter(r=>r.canIssue).length],['verified','ยืนยันบัญชีแล้ว',rows.filter(r=>r.verified).length],['all','ทั้งหมด',rows.length]];
 const run=async(id:string,work:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(id);try{await work()}catch(e){window.alert(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ')}finally{lock.current=false;setBusy('')}};
 const confirm=(p:PaymentTransaction)=>{const destination=drafts[p.id];if(!destination||p.paymentConfirmation?.acknowledgement)return;const confirmation=confirmActualPaymentDestination(destination,settings,currentUser,th);if(!confirmation)return;void run(p.id,async()=>{await onSavePayment({...p,paymentConfirmation:confirmation,updatedAt:new Date().toISOString()});setDrafts(v=>({...v,[p.id]:''}))})};
 const viewSlip=(p:PaymentTransaction)=>{if(!p.slipPath||lock.current)return;const win=window.open('','_blank');if(!win){window.alert('กรุณาอนุญาต Pop-up เพื่อเปิดสลิป');return;}void run(p.id,async()=>{try{const url=await onGetSlip(p.slipPath);win.opener=null;win.location.href=url;}catch(e){win.close();throw e;}})};
 const issue=(r:typeof rows[number])=>{if(r.ack){setReceipt(r.ack);return;}if(!r.booking||!r.canIssue)return;const ack=preparePaymentAcknowledgement(r.p,r.booking,invoices,th);if(!ack)return;void run(r.p.id,async()=>{await onSavePayment({...r.p,paymentConfirmation:{...r.p.paymentConfirmation!,acknowledgement:ack},updatedAt:new Date().toISOString()});setReceipt(ack)})};
 return <div className="bo-list-page"><style>{`
 .bo-pr-stack{display:grid;gap:14px}.bo-pr-card{padding:18px!important;min-width:0}.bo-pr-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}.bo-pr-name{font-size:17px;font-weight:600;color:#48382a;overflow-wrap:anywhere}.bo-pr-meta{font-size:12px;color:#82776b;line-height:1.7;overflow-wrap:anywhere}.bo-pr-money{font-size:22px;font-weight:600;color:#315f50;white-space:nowrap}.bo-pr-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:14px;margin-top:14px;padding-top:14px;border-top:1px solid #e6dccd}.bo-pr-field{min-width:0}.bo-pr-field>small{display:block;font-size:12px;color:#82776b;margin-bottom:5px}.bo-pr-field select{width:100%;min-width:0;box-sizing:border-box;border:1px solid #e6dccd;border-radius:8px;background:#fff;padding:10px}.bo-pr-field button{max-width:100%;white-space:normal}.bo-pr-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}.bo-pr-actions button{max-width:100%;white-space:normal}.bo-pr-action-panel{background:#faf8f2;border:1px solid #e6dccd;border-radius:9px;padding:12px;margin-top:12px}.bo-pr-counts{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin-bottom:16px}@media(max-width:600px){.bo-pr-card{padding:12px!important}.bo-pr-money{font-size:18px}.bo-pr-actions>*{flex:1 1 130px}}
 `}</style><header className="bo-page-header"><div><h1 className="bo-page-title">รับชำระเงิน</h1><p style={{fontSize:13,color:'#82776b',margin:'6px 0 0'}}>ตรวจสลิป · ยืนยันบัญชีรับเงินจริง · ออกใบเสร็จ โดยไม่ต้องออกจากหน้านี้</p></div></header>
 <div className="bo-pr-counts">{counts.map(([key,label,count])=><button type="button" key={key} className="bo-section-card" style={{padding:'14px 16px',textAlign:'left',borderColor:filter===key?'#b18d51':undefined}} onClick={()=>{setFilter(String(key));setPage(1)}}><span style={{display:'block',fontSize:12,color:'#82776b'}}>{label}</span><strong style={{fontSize:24}}>{count}</strong><small> รายการ</small></button>)}</div>
 <section className="bo-section-card" style={{padding:12,marginBottom:14}}><div className="bo-list-card-toolbar" style={{margin:0}}><label className="bo-search"><Search size={16}/><input aria-label="ค้นหารายการรับชำระ" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder="ค้นหาชื่อลูกค้า, Invoice, PNR, อ้างอิง..."/></label><div className="bo-filter-chips">{[['pending','รอยืนยันบัญชี'],['receipt','รอออกใบเสร็จ'],['verified','ยืนยันแล้ว'],['missing','ไม่มีสลิป'],['all','ทั้งหมด']].map(([key,label])=><button type="button" key={key} className={filter===key?'active':''} onClick={()=>{setFilter(key);setPage(1)}}>{label}</button>)}</div></div></section>
 <div className="bo-pr-stack">{filtered.slice((activePage-1)*15,activePage*15).map(r=>{
 const p=r.p, locked=Boolean(p.paymentConfirmation?.acknowledgement), selected=drafts[p.id]||'';
 return <section key={p.id} className="bo-section-card bo-pr-card"><div className="bo-pr-head"><div style={{flex:'1 1 220px',minWidth:0}}><div className="bo-pr-name">{r.booking?.customerName||r.ack?.customerName||'ไม่พบข้อมูลลูกค้า'}</div><div className="bo-pr-meta">{r.booking?.packageName||'—'}{r.booking?.travelStartDate?' · เดินทาง '+boDate(r.booking.travelStartDate):''}{r.booking?.sourceQuotationNo?' · '+r.booking.sourceQuotationNo:''}</div><div style={{fontWeight:500,marginTop:6}}>{labels[p.type]||p.type}</div><div className="bo-pr-meta">{r.invoice?.invoiceNo||'ไม่พบเลข Invoice ที่เชื่อมโยง'} · {boDate(p.paidAt)}</div></div><div style={{textAlign:'right'}}><div className="bo-pr-money" style={{color:p.type==='refund'?'#a23e32':undefined}}>{money((p.type==='refund'?-1:1)*Math.abs(p.amount))}</div><BoTag value={r.verified?'paid':'pending'} label={r.verified?'ยืนยันบัญชีแล้ว':'รอยืนยันบัญชี'} color={r.verified?'green':''}/></div></div>
 <div className="bo-pr-body"><div className="bo-pr-field"><small>หลักฐานการชำระ</small>{p.slipPath?<button className="bo-secondary-btn" type="button" disabled={Boolean(busy)} onClick={()=>viewSlip(p)}><FileText size={15}/>ดูสลิป</button>:<span className="bo-pr-meta">ยังไม่ได้แนบสลิป</span>}<div className="bo-pr-meta">{p.slipFileName||''}</div></div><div className="bo-pr-field"><small>อ้างอิง / ผู้ชำระ</small><div>{p.reference||'—'}</div><div className="bo-pr-meta">{p.note||''}</div></div><div className="bo-pr-field"><small>{p.type==='refund'?'บัญชีจ่ายคืนจริง':'บัญชีรับเงินจริง'}</small><strong>{accounts[p.paymentConfirmation?.destination||'']||'ยังไม่ได้ยืนยัน'}</strong>{p.paymentConfirmation?.confirmedAt&&<div className="bo-pr-meta">ยืนยัน {boDate(p.paymentConfirmation.confirmedAt)}</div>}</div></div>
 {!locked&&<div className="bo-pr-action-panel"><div className="bo-pr-field"><small>{r.verified?'แก้ไขบัญชีเมื่อหลักฐานไม่ตรง':'เลือกบัญชีจากหลักฐานรับเงินจริง'}</small><select aria-label="เลือกบัญชีรับเงินจริง" value={selected} disabled={Boolean(busy)} onChange={e=>setDrafts(v=>({...v,[p.id]:e.target.value as ActualPaymentDestination|''}))}><option value="">เลือกบัญชี</option>{Object.entries(accounts).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></div><div className="bo-pr-actions"><button type="button" className="bo-primary-btn" disabled={!selected||Boolean(busy)} onClick={()=>confirm(p)}>{busy===p.id?'กำลังดำเนินการ':'ยืนยันบัญชี'}</button></div></div>}
 <div className="bo-pr-actions">{r.ack||r.canIssue?<button className="bo-primary-btn" type="button" disabled={Boolean(busy)} onClick={()=>issue(r)}><FileText size={15}/>{r.ack?'ดูใบเสร็จ PDF':'ออกใบเสร็จรับเงิน'}</button>:r.verified&&p.paymentConfirmation?.destination==='company_transfer'?<span className="bo-pr-meta">บัญชีบริษัท · ฝ่ายบัญชีออกใบเสร็จ</span>:null}{r.booking&&<button className="bo-secondary-btn" type="button" onClick={()=>onOpenBooking(r.booking!.id)}>เปิด Booking / แก้ไขสลิป</button>}{r.invoice&&r.booking&&<button className="bo-secondary-btn" type="button" onClick={()=>onOpenInvoice(r.invoice!.id)}>เปิด Invoice</button>}</div>
 </section>})}{!filtered.length&&<section className="bo-section-card" style={{textAlign:'center',padding:32}}>ไม่มีรายการในหมวดนี้</section>}</div>
 {pages>1&&<div className="bo-pagination"><span>{filtered.length} รายการ</span><div><button type="button" disabled={activePage<=1} onClick={()=>setPage(activePage-1)}>ก่อนหน้า</button>{activePage} / {pages}<button type="button" disabled={activePage>=pages} onClick={()=>setPage(activePage+1)}>ถัดไป</button></div></div>}
 {receipt&&<Modal open={true} title="ใบเสร็จรับเงิน / Receipt" wide onClose={()=>setReceipt(null)}><SavedReceiptPreview receipt={receipt} settings={settings} onClose={()=>setReceipt(null)}/></Modal>}</div>;
}

function ReviewHub({initialTab,trackings,invoices,payments,quotations,onOpen,onRefresh,onCreate,onAgentRate}:{initialTab:string;trackings:CustomerTracking[];invoices:PaymentInvoice[];payments:PaymentTransaction[];quotations:QuotationRecord[];onOpen:(row:ReviewRow)=>void;onRefresh:()=>void;onCreate:()=>void;onAgentRate:()=>void}){
 const [q,setQ]=useState(''),[filter,setFilter]=useState(initialTab==='bookings'?'active':'all'),[page,setPage]=useState(1);
 const tab=initialTab;
 const byId=new Map(trackings.map(t=>[t.id,t]));
 const invById=new Map(invoices.map(t=>[t.id,t]));
 const bookingRef=(id:string)=>byId.get(id)?.sourceQuotationNo||'—';
 const groups:Record<string,ReviewRow[]>={
 quotations:quotations.map(t=>({id:t.id,ref:t.quotationNo,customer:t.customerName,detail:t.packageName,date:t.createdAt,status:t.status,amount:t.totalAmount,trackingId:t.convertedTrackingId,quotationId:t.id,searchExtra:t.phone})),
 bookings:trackings.map(t=>({id:t.id,ref:t.sourceQuotationNo||'—',customer:t.customerName,detail:t.packageName,date:t.travelStartDate,status:t.status,amount:t.grandTotalAmount??t.totalAmount,trackingId:t.id,searchExtra:[t.flightPnr,t.phone].join(' '),stage:stageLabel(getJourneyStage(t),true),nextAction:nextRecommendedAction(t,true),due:t.nextActionDueDate,owner:t.salesOwnerName,endDate:t.travelEndDate,journey:getJourneyStage(t),closed:t.status!=='lost'&&(Boolean(t.closedAt)||t.status==='completed'||getJourneyStage(t)==='closed'),cancelled:t.status==='lost'||getJourneyStage(t)==='cancelled',active:!['closed','cancelled'].includes(getJourneyStage(t))&&t.status!=='completed'&&!t.closedAt})),
 invoices:invoices.map(t=>({id:t.id,ref:t.invoiceNo,customer:byId.get(t.trackingId)?.customerName||'—',detail:t.title||'Invoice '+t.sequenceNumber,date:t.issueDate,status:t.status,amount:t.amount,trackingId:t.trackingId,invoiceId:t.id,bookingRef:bookingRef(t.trackingId),kind:t.installment})),
 payments:payments.map(t=>({id:t.id,ref:t.paymentConfirmation?.acknowledgement?.number||'—',customer:byId.get(t.trackingId)?.customerName||'—',detail:({ticket_deposit:'ค่าตั๋ว / งวด 1',package_balance:'ค่าแพ็กเกจ / งวด 2',full_payment:'ชำระเต็มจำนวน',supplemental:'รายการเพิ่มเติม',refund:'คืนเงิน',other:'อื่น ๆ'} as Record<string,string>)[t.type]||t.type,date:t.paidAt,status:t.paymentConfirmation?.destination||'unverified',amount:t.amount,trackingId:t.trackingId,bookingRef:bookingRef(t.trackingId),invoiceRef:invById.get(t.invoiceId)?.invoiceNo||'—',reference:t.reference||'—',kind:t.type})),
 receipts:payments.flatMap(t=>{const v=t.paymentConfirmation?.acknowledgement;return v?[{id:t.id,ref:v.number,customer:v.customerName,detail:v.packageName,date:v.issuedAt,status:'issued',amount:v.amount,trackingId:t.trackingId,receiptPaymentId:t.id,invoiceRef:v.invoiceNo}]:[]})
 };
 const titles:Record<string,string>={quotations:'ใบเสนอราคา',bookings:'ติดตามลูกค้า',invoices:'ใบแจ้งหนี้',payments:'รับชำระเงิน',receipts:'ใบเสร็จรับเงิน'};
 const placeholders:Record<string,string>={quotations:'ค้นหาเลขที่ QT, ชื่อลูกค้า, โปรแกรม...',bookings:'ค้นหา BK no, ชื่อลูกค้า, PNR, โปรแกรม...',invoices:'ค้นหา INV no., ลูกค้า...',payments:'ค้นหา RC no, reference, ลูกค้า...',receipts:'ค้นหาเลขที่ใบเสร็จ, ลูกค้า...'};
 const filters:Record<string,string[]>={quotations:['sent','confirmed','converted','lost'],bookings:['active','won','due','completed','lost'],invoices:['pending','invoiced','paid','overdue','cancelled'],payments:[],receipts:[]};
 const rows=groups[tab]||[];
 const todayParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const today=['year','month','day'].map(k=>todayParts.find(p=>p.type===k)?.value||'').join('-');
 const dateOnly=(v?:string)=>/^\d{4}-\d{2}-\d{2}/.test(v||'')?(v||'').slice(0,10):'';
 const tripGroup=(t:ReviewRow)=>{const start=dateOnly(t.date),end=dateOnly(t.endDate);if(!start)return 3;if(t.journey==='traveling'||(start<=today&&end>=today&&Boolean(end)&&!['returned','feedback_requested','feedback_received','closed','cancelled'].includes(t.journey||'')))return 0;if(start>=today)return 1;return 2;};
 const compareBooking=(a:ReviewRow,b:ReviewRow)=>{const ga=tripGroup(a),gb=tripGroup(b);if(ga!==gb)return ga-gb;const da=dateOnly(a.date),db=dateOnly(b.date);if(ga===1||ga===0)return da.localeCompare(db)||a.customer.localeCompare(b.customer,'th');if(ga===2)return (dateOnly(b.endDate)||db).localeCompare(dateOnly(a.endDate)||da)||a.customer.localeCompare(b.customer,'th');return (a.due||'9999').localeCompare(b.due||'9999')||a.customer.localeCompare(b.customer,'th');};
 const daysUntil=(v:string)=>{const d=dateOnly(v);return d?Math.round((Date.parse(d+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000):null;};
 const isDue=(t:ReviewRow)=>Boolean(t.active&&t.due&&t.due.slice(0,10)<=today);
 const filterLabels:Record<string,string>={...boLabels,active:'กำลังติดตาม',due:'ถึงกำหนด / งานค้าง',all:'ทั้งหมด',won:'ยืนยันการจองแล้ว',completed:'ปิดจบงาน',lost:'ยกเลิก'};
 const filtered=rows.filter(t=>(tab==='bookings'?(filter==='completed'?t.closed:filter==='lost'?t.cancelled:filter==='due'?isDue(t):filter==='active'||filter==='all'?t.active:t.active&&t.status===filter):(filter==='all'||t.status===filter))&&[t.ref,t.customer,t.detail,t.date,t.bookingRef,t.invoiceRef,t.reference,t.searchExtra,t.owner,t.stage,t.nextAction].join(' ').toLowerCase().includes(q.trim().toLowerCase())).sort((a,b)=>tab==='bookings'?compareBooking(a,b):(b.date||'').localeCompare(a.date||''));
 const pages=Math.max(1,Math.ceil(filtered.length/20)),activePage=Math.min(page,pages);
 const mono=(v?:string)=><span className="bo-mono">{v||'—'}</span>;
 type Col={title:string;render:(t:ReviewRow)=>React.ReactNode};
 const cols:Record<string,Col[]>={
 quotations:[{title:'เลขที่',render:t=>mono(t.ref)},{title:'ลูกค้า',render:t=>t.customer},{title:'โปรแกรม',render:t=><span className="bo-truncate" title={t.detail}>{t.detail}</span>},{title:'ยอด',render:t=>boMoney(t.amount)},{title:'สถานะ',render:t=><BoTag value={t.status}/>},{title:'วันที่',render:t=>boDate(t.date)}],
 bookings:[{title:'เลขที่',render:t=>mono(t.ref)},{title:'ลูกค้า',render:t=>t.customer},{title:'โปรแกรม',render:t=><span className="bo-truncate" title={t.detail}>{t.detail}</span>},{title:'เดินทาง',render:t=><div style={{whiteSpace:'nowrap'}}>{boDate(t.date)}{t.active&&tripGroup(t)===0?<div style={{fontSize:11,color:'#187052',fontWeight:600}}>กำลังเดินทาง</div>:t.active&&tripGroup(t)===1&&daysUntil(t.date)!==null?<div style={{fontSize:11,color:daysUntil(t.date)!<=7?'#a23e32':'#82776b',fontWeight:500}}>{daysUntil(t.date)===0?'เดินทางวันนี้':'อีก '+daysUntil(t.date)+' วัน'}</div>:t.active&&tripGroup(t)===2?<div style={{fontSize:11,color:'#82776b'}}>ติดตามหลังเดินทาง</div>:null}</div>},{title:'ยอด',render:t=>boMoney(t.amount)},{title:'ขั้นตอนปัจจุบัน',render:t=><BoTag value={t.status==='lost'?'lost':t.status==='completed'?'paid':'stage'} label={t.stage}/>},{title:'สิ่งที่ต้องทำต่อ',render:t=><div style={{minWidth:150,whiteSpace:'normal'}}><strong style={{fontSize:12,fontWeight:500}}>{t.nextAction||'—'}</strong>{t.due&&<div style={{fontSize:11,color:isDue(t)?'#b33a34':'#82776b'}}>{isDue(t)?'ถึงกำหนด: ':'กำหนด: '}{boDate(t.due)}</div>}{t.owner&&<div style={{fontSize:11,color:'#82776b'}}>{t.owner}</div>}</div>},{title:'ดำเนินการ',render:t=><button type="button" className="bo-primary-btn" style={{padding:'7px 10px',minHeight:32,whiteSpace:'nowrap'}} onClick={e=>{e.stopPropagation();onOpen(t)}}>{t.active?'ติดตามต่อ':'ดูรายละเอียด'}</button>}],
 invoices:[{title:'เลขที่',render:t=>mono(t.ref)},{title:'BK / QT',render:t=>mono(t.bookingRef)},{title:'ลูกค้า',render:t=>t.customer},{title:'งวด',render:t=><BoTag value={t.kind||''} label={t.kind==='deposit'?'Invoice 1 · ค่าตั๋ว':t.kind==='balance'?'Invoice 2 · ค่าแพ็กเกจ':t.kind==='full'?'ชำระเต็มจำนวน':t.detail} color={t.kind==='balance'?'violet':''}/>},{title:'ยอด',render:t=>boMoney(t.amount)},{title:'สถานะ',render:t=><BoTag value={t.status}/>},{title:'วันที่',render:t=>boDate(t.date)}],
 payments:[{title:'ใบเสร็จ',render:t=>mono(t.ref)},{title:'BK / QT',render:t=>mono(t.bookingRef)},{title:'INV',render:t=>mono(t.invoiceRef)},{title:'ลูกค้า',render:t=>t.customer},{title:'ประเภท',render:t=><BoTag value={t.kind||''} label={t.detail}/>},{title:'ยอด',render:t=>boMoney(t.amount)},{title:'อ้างอิง',render:t=>t.reference},{title:'วันที่',render:t=>boDate(t.date)}],
 receipts:[{title:'เลขที่',render:t=>mono(t.ref)},{title:'ลูกค้า',render:t=>t.customer},{title:'INV',render:t=>mono(t.invoiceRef)},{title:'ยอด',render:t=>boMoney(t.amount)},{title:'สถานะ',render:t=><BoTag value={t.status}/>},{title:'วันที่',render:t=>boDate(t.date)}]
 };
 const columns=cols[tab]||cols.bookings;
 if(tab==='invoices')return <InvoiceCustomerGroups trackings={trackings} invoices={invoices} payments={payments} onOpen={onOpen}/>;
 return <div className="bo-list-page"><header className="bo-page-header"><div><h1 className="bo-page-title">{titles[tab]||'เอกสาร'}</h1>{tab==='bookings'&&<p style={{fontSize:13,color:'#82776b',margin:'6px 0 0'}}>แสดงงานที่ยังไม่ปิด เรียงตามวันเดินทางใกล้ที่สุด · งานค้างแสดงกำหนดติดตาม</p>}</div><div className="bo-page-header-actions">{tab==='quotations'&&<button className="bo-secondary-btn" onClick={onAgentRate}><FileText size={16}/>ใบราคา Agent</button>}{['quotations','bookings'].includes(tab)&&<button className="bo-primary-btn" onClick={onCreate}><Plus size={16}/>{tab==='quotations'?'สร้างใบเสนอราคา':'สร้างการจองใหม่'}</button>}</div></header>{tab==='bookings'&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:12,marginBottom:16}}>{[['active','กำลังติดตาม',rows.filter(t=>t.active).length],['won','ยืนยันการจองแล้ว',rows.filter(t=>t.active&&t.status==='won').length],['due','ถึงกำหนด / งานค้าง',rows.filter(isDue).length],['completed','ปิดจบงาน',rows.filter(t=>t.closed).length],['lost','ยกเลิก',rows.filter(t=>t.cancelled).length]].map(([key,label,count])=><button type="button" key={key} className="bo-section-card" style={{textAlign:'left',padding:'14px 18px',color: '#3b332a',borderColor:filter===key?'#b18d51':undefined}} onClick={()=>{setFilter(String(key));setPage(1)}}><span style={{display:'block',fontSize:12,color:'#82776b'}}>{label}</span><strong style={{display:'block',fontSize:24,marginTop:4}}>{count}</strong></button>)}</div>}<section className="bo-section-card"><div className="bo-list-card-toolbar"><label className="bo-search"><Search size={16}/><input aria-label="ค้นหา" value={q} placeholder={placeholders[tab]} onChange={e=>{setQ(e.target.value);setPage(1)}}/></label>{(filters[tab]||[]).length>0&&<div className="bo-filter-chips">{(tab==='bookings'?filters[tab]:['all',...filters[tab]]).map(v=><button type="button" className={filter===v?'active':''} key={v} onClick={()=>{setFilter(v);setPage(1)}}>{filterLabels[v]||v}</button>)}</div>}</div><div className="bo-table-wrap"><table className="bo-table"><thead><tr>{columns.map(c=><th key={c.title}>{c.title}</th>)}</tr></thead><tbody>{filtered.slice((activePage-1)*20,activePage*20).map(t=><tr key={t.id} className="clickable" tabIndex={0} onClick={()=>onOpen(t)} onKeyDown={e=>{if(e.key==='Enter')onOpen(t)}}>{columns.map(c=><td key={c.title}>{c.render(t)}</td>)}</tr>)}{!filtered.length&&<tr><td colSpan={columns.length} style={{padding:30,textAlign:'center'}}>ไม่พบรายการ</td></tr>}</tbody></table></div>{pages>1&&<div className="bo-pagination"><span>{filtered.length} รายการ</span><div><button disabled={activePage<=1} onClick={()=>setPage(activePage-1)}>ก่อนหน้า</button>{activePage} / {pages}<button disabled={activePage>=pages} onClick={()=>setPage(activePage+1)}>ถัดไป</button></div></div>}</section></div>
}
function DesignerDashboard({user,trackings,quotations,onNavigate,onBooking}:{user:User;trackings:CustomerTracking[];quotations:QuotationRecord[];onNavigate:(path:string)=>void;onBooking:(id:string)=>void}){
 const active=trackings.filter(x=>!['lost','completed'].includes(x.status)&&!x.closedAt&&!['closed','cancelled'].includes(getJourneyStage(x)));
 const year=new Date().getFullYear(),today=new Date().toISOString().slice(0,10);
 const annual=trackings.filter(x=>x.status!=='lost'&&x.travelStartDate?.startsWith(String(year)));
 const pax=annual.reduce((n,x)=>n+Number(x.passengerCount||0)+(x.travelerAdditions||[]).filter(a=>a.status!=='cancelled').reduce((p,a)=>p+Number(a.passengerCount||0),0),0);
 const upcoming=active.filter(x=>x.travelStartDate&&x.travelStartDate>=today).sort((a,b)=>a.travelStartDate.localeCompare(b.travelStartDate)).slice(0,5),tasks=active.filter(x=>x.nextAction).slice(0,5);
 const shortcuts=[{label:'ใบเสนอราคา',path:'/admin/quotations',Icon:Calculator},{label:'ติดตามลูกค้า',path:'/admin/bookings',Icon:ClipboardList},{label:'การตลาด',path:'/admin/marketing',Icon:Megaphone},...(user.role==='admin'?[{label:'ข้อมูลหลัก',path:'/admin/settings',Icon:Settings2}]:[])];
 return <div className="bo-list-page"><style>{'.bo-dash-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:24px}.bo-dash-stat{background:white;border:1px solid #e4e8e5;border-radius:22px;padding:24px;box-shadow:0 8px 24px #40332308}.bo-dash-stat span{display:block;color:#7f8983;font-size:13px}.bo-dash-stat strong{display:block;font-size:28px;color:#234438;margin-top:6px}.bo-dash-grid{display:grid;grid-template-columns:2fr 1fr;gap:20px;align-items:start;margin-bottom:16px}.bo-dash-head{font-size:16px;font-weight:500;margin:0 0 14px;padding-bottom:14px;border-bottom:1px solid #e6dccd}.bo-dash-row{display:block;background:none;border:0;color:inherit;text-align:left;width:100%;font-size:13px;padding:5px 0;cursor:pointer}.bo-dash-shortcuts{display:flex;gap:8px;flex-wrap:wrap}.bo-dash-shortcuts button,.bo-dash-shortcuts a{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border:1px solid #e6dccd;border-radius:8px;background:#fffdf9;color:#3b332a;font-size:13px;text-decoration:none}.bo-dash-shortcuts svg{width:17px;height:17px}@media(max-width:1000px){.bo-dash-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.bo-dash-grid{grid-template-columns:1fr}}'}</style><header className="bo-page-header"><div><h1 className="bo-page-title">Dashboard</h1><div style={{color:'#82776b',fontSize:14,marginTop:4}}>{user.name} · {user.role}</div></div></header><div className="bo-dash-stats">{[['กำลังติดตาม',active.length],['ส่ง QT แล้ว',trackings.filter(x=>x.status==='quote_sent').length],['ปิดการขาย',trackings.filter(x=>x.status==='won').length],['ใบเสนอราคา',quotations.length]].map(([label,n])=><article className="bo-dash-stat" key={label}><span>{label}</span><strong>{n}</strong></article>)}</div><div className="bo-dash-grid"><section className="bo-section-card"><h2 className="bo-dash-head">ทริปใกล้เดินทาง</h2>{upcoming.length?upcoming.map(x=><button className="bo-dash-row" key={x.id} onClick={()=>onBooking(x.id)}><span className="bo-mono">{x.sourceQuotationNo||'—'}</span> {x.customerName} · {boDate(x.travelStartDate)}</button>):<p>ไม่มีทริปที่กำหนดวันเดินทาง</p>}</section><section className="bo-section-card"><h2 className="bo-dash-head">งานที่ต้องทำ</h2>{tasks.length?tasks.map(x=><button className="bo-dash-row" key={x.id} onClick={()=>onBooking(x.id)}>{x.customerName} — {x.nextAction}</button>):<p>ไม่มีงานค้าง</p>}</section></div><section className="bo-section-card"><h2 className="bo-dash-head">เมนูลัด</h2><div className="bo-dash-shortcuts">{shortcuts.map(({label,path,Icon})=><button key={path} onClick={()=>onNavigate(path)}><Icon/>{label}</button>)}<a href="/" target="_blank" rel="noreferrer"><Globe2/>เปิดเว็บไซต์</a></div></section><section className="bo-section-card" style={{marginTop:16}}><h2 className="bo-dash-head">ผู้เดินทางปี {year+543}</h2><strong style={{fontSize:24,color:'#234438'}}>{pax} ท่าน</strong></section></div>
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
  const convertingQuote=React.useRef(false);
  const archivedQuote = quotations.find(q=>q.id===savedDocument?.quotationId);
  const archivedReceipt = payments.find(p=>p.id===savedDocument?.receiptPaymentId)?.paymentConfirmation?.acknowledgement;
  const [reviewMode,setReviewMode] = useState(false);
  const detailRoute = currentPath.match(/^\/admin\/(bookings|invoices|payments)\/([^/]+)\/?$/);
  const detailId = detailRoute ? decodeURIComponent(detailRoute[2]) : '';
  const invoiceRouteId = detailRoute?.[1]==='invoices' ? detailId : undefined;
  const paymentRoute = detailRoute?.[1]==='payments' ? payments.find(p=>p.id===detailId) : undefined;
  const trackingRouteId = detailRoute?.[1]==='bookings' && detailId!=='new' ? detailId : paymentRoute?.trackingId;
  const moduleTab = currentPath.match(/^\/admin\/(quotations|bookings|invoices|payments|receipts)\/?$/)?.[1];
  const [loadError,setLoadError] = useState('');
  const [dataRevision,setDataRevision]=useState(0);
  const [refreshing,setRefreshing]=useState(false);
  const refreshLock=React.useRef(false);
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
    const target = canonicalPath(targetPath || WORKSPACE_PATHS[next]);
    setReviewTarget(null);setSavedDocument(null);setReviewMode(false);
    setWorkspace(workspaceFromPath(target));
    if (typeof window === 'undefined') return;
    if (window.location.pathname === target) {
      setCurrentPath(target);
      return;
    }
    const method = historyMode === 'replace' ? 'replaceState' : 'pushState';
    window.history[method]({ workspace: next }, '', target);
    setCurrentPath(target);
    // App owns route state; only genuine browser back/forward uses popstate.
  }

  useEffect(() => {
    function handlePopState() {
      setReviewTarget(null);setSavedDocument(null);setReviewMode(false);
      const next = workspaceFromPath(window.location.pathname);
      const canonical=canonicalPath(window.location.pathname);
      if(canonical!==window.location.pathname)window.history.replaceState({workspace:next},'',canonical);
      setCurrentPath(canonical);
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
      return true;
    } catch (error: any) {
      setLoadError(error?.message || 'โหลดข้อมูลไม่สำเร็จ');
      notify(`${t('error')}: ${error?.message || 'Unknown error'}`, 'error');
      return false;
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
              const canonical=canonicalPath(window.location.pathname);
              setCurrentPath(canonical);
              window.history.replaceState({ workspace: requested }, '', canonical);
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
    
    await loadData(false);
    const requested = workspaceFromPath(window.location.pathname);
    const allowed = requested === 'admin' && user.role !== 'admin' ? 'dashboard' : requested;
    const allowedPath = allowed === requested ? canonicalPath(window.location.pathname) : WORKSPACE_PATHS.dashboard;
    setWorkspace(allowed);
    setCurrentPath(allowedPath);
    window.history.replaceState({ workspace: allowed }, '', allowedPath);
  }

  async function logout() {
    if(simulationDirty&&!window.confirm('ออกจากระบบและทิ้งรายการทดลองทั้งหมด?'))return;
    await supabaseAuth.signOut();
    setCurrentUser(null);
    setSavedDocument(null);setReviewTarget(null);setSimulationDirty(false);clearStagingTrackingDrafts();testSlips.clear();delete document.documentElement.dataset.stagingDirty;
    setSettings(null);setTrackings([]);setInvoices([]);setPayments([]);setQuotations([]);setUsers([]);setHotels([]);setPackages([]);setTourPrograms([]);setTourAttractions([]);setTourFestivals([]);
    setWorkspace('dashboard');
    setCurrentPath('/admin');
    if (typeof window !== 'undefined') window.history.replaceState({}, '', '/admin');
  }


  // Staging working copy: no production database mutations.
  const [simulationDirty,setSimulationDirty] = useState(false);
  const [testSlips] = useState(()=>new Map<string,File>());
  function changed(message='บันทึกในชุดทดลองเท่านั้น') {
    document.documentElement.dataset.stagingDirty='true';
    setSimulationDirty(true);
    notify('STAGING: '+message);
  }
  function upsert<T extends {id:string}>(set:React.Dispatch<React.SetStateAction<T[]>>, value:T) {
    set(items=>items.some(x=>x.id===value.id)?items.map(x=>x.id===value.id?value:x):[value,...items]);
    changed();
  }
  function remove<T extends {id:string}>(set:React.Dispatch<React.SetStateAction<T[]>>,id:string) {
    set(items=>items.filter(x=>x.id!==id)); changed('ลบจากชุดทดลองเท่านั้น');
  }
  const refresh = async () => {
    if(refreshLock.current)return;
    if(!window.confirm('โหลดข้อมูลจริงใหม่ และทิ้งฟอร์ม / Draft / รายการทดลองที่ยังไม่ได้เก็บทั้งหมด?'))return;
    refreshLock.current=true;setRefreshing(true);
    try{
      if(!await loadData(false)){setLoadError('');return;}
      clearStagingTrackingDrafts();testSlips.clear();setSavedDocument(null);setReviewTarget(null);setSimulationDirty(false);delete document.documentElement.dataset.stagingDirty;setDataRevision(v=>v+1);notify('โหลดข้อมูลจริงใหม่แล้ว');
    }finally{refreshLock.current=false;setRefreshing(false);}
  };
  const saveSettings=async(value:GlobalSettings)=>{setSettings(value);changed();};
  const uploadLogo=async(file:File):Promise<string>=>{
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>2*1024*1024)throw Error('รองรับ PNG/JPG/WEBP ไม่เกิน 2 MB');
    const url=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('อ่านไฟล์ไม่สำเร็จ'));reader.readAsDataURL(file);});
    setSettings(prev=>prev?{...prev,logoUrl:url}:prev);changed('ทดลองอัปโหลดโลโก้');return url;
  };
  const resetLogo=async()=>{setSettings(prev=>prev?{...prev,logoUrl:''}:prev);changed();};
  const saveHotel=async(value:Hotel)=>upsert(setHotels,value);
  const deleteHotel=async(id:string)=>remove(setHotels,id);
  const savePackage=async(value:TourPackage)=>upsert(setPackages,value);
  const deletePackage=async(id:string)=>remove(setPackages,id);
  const createUser=async(value:CreateSystemUserInput):Promise<User>=>{
    if(users.some(u=>u.email.toLowerCase()===value.email.toLowerCase()))throw Error('อีเมลซ้ำ');
    const created:User={id:'test-'+crypto.randomUUID(),name:value.name,email:value.email,role:value.role,createdAt:new Date().toISOString()};
    upsert(setUsers,created);return created;
  };
  const saveUser=async(value:User)=>upsert(setUsers,value);
  const deleteUser=async(id:string)=>remove(setUsers,id);
  const saveTracking=async(value:CustomerTracking)=>upsert(setTrackings,value);
  const deleteTracking=async(id:string)=>{remove(setTrackings,id);setInvoices(rows=>rows.filter(i=>i.trackingId!==id));setPayments(rows=>rows.filter(p=>p.trackingId!==id));};
  const saveQuotation=async(value:QuotationRecord)=>upsert(setQuotations,value);
  const deleteQuotation=async(id:string)=>remove(setQuotations,id);
  const saveTourProgram=async(value:TourProgram)=>upsert(setTourPrograms,value);
  const deleteTourProgram=async(id:string)=>remove(setTourPrograms,id);
  const saveTourAttraction=async(value:TourAttraction)=>upsert(setTourAttractions,value);
  const deleteTourAttraction=async(id:string)=>remove(setTourAttractions,id);
  const saveTourFestival=async(value:TourFestival)=>upsert(setTourFestivals,value);
  const deleteTourFestival=async(id:string)=>remove(setTourFestivals,id);
  const saveInvoice=async(value:PaymentInvoice)=>upsert(setInvoices,value);
  const deleteInvoice=async(id:string)=>remove(setInvoices,id);
  const savePayment=async(value:PaymentTransaction)=>upsert(setPayments,value);
  const deletePayment=async(id:string)=>remove(setPayments,id);
  const uploadPaymentSlip=async(trackingId:string,paymentId:string,file:File)=>{
    const path='staging-local/'+trackingId+'/'+paymentId+'/'+crypto.randomUUID();testSlips.set(path,file);changed('ทดลองแนบสลิป');return {path,fileName:file.name,mimeType:file.type,size:file.size};
  };
  const getPaymentSlipUrl=async(path:string)=>{
    if(path.startsWith('staging-local/')){const file=testSlips.get(path);if(!file)throw Error('ไม่พบไฟล์ในชุดทดลอง');return URL.createObjectURL(file);}
    return database.getPaymentSlipUrl(path);
  };
  const deletePaymentSlip=async(path:string)=>{testSlips.delete(path);changed('ลบสลิปในชุดทดลองเท่านั้น');};

  async function startBookingFromQuote(quote:QuotationRecord) {
    if(!currentUser||!settings||convertingQuote.current)return;
    const existing=trackings.find(t=>t.id===quote.convertedTrackingId||t.sourceQuotationId===quote.id);
    if(existing){navigateWorkspace('tracking','/admin/bookings/'+encodeURIComponent(existing.id));return;}
    if(quote.status==='lost'||quote.status==='converted'){notify('ไม่สามารถสร้างการจองซ้ำจากใบเสนอราคานี้','error');return;}
    if(!window.confirm('ยืนยันลูกค้าตกลงราคาแล้ว และสร้าง Booking จาก '+quote.quotationNo+'?'))return;
    convertingQuote.current=true;
    try {
      const booking=bookingFromQuotation(quote,{settings,packages,currentUser});
      await saveTracking(booking);
      await saveQuotation({...quote,status:'converted',convertedTrackingId:booking.id,confirmedAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
      navigateWorkspace('tracking','/admin/bookings/'+encodeURIComponent(booking.id));
    } finally {convertingQuote.current=false;}
  }

  if (!isSupabaseConfigured) return <div style={{padding:32}}>STAGING — ไม่พบการตั้งค่าฐานข้อมูลจริง จึงไม่เปิดข้อมูล Demo</div>;
  if (loadError) return <div style={{padding:32}}><h2>STAGING — โหลดข้อมูลไม่สำเร็จ</h2><p>{loadError}</p><button onClick={()=>void loadData()}>ลองอีกครั้ง</button><button onClick={()=>{setLoadError('');void logout()}}>ออกจากระบบ</button></div>;
  if (loading || (currentUser && !settings)) {
    return <div className="app-loading"><RefreshCw/><strong>{t('loading')}</strong><span>Bhutan Center Pricing</span></div>;
  }

  return <>
    {!currentUser && <Login users={users} onSuccess={loginSuccess}/>} 
    {currentUser && settings && <UnifiedBackOfficeShell key={dataRevision} currentUser={currentUser} settings={settings} workspace={workspace} currentPath={currentPath} onNavigate={(next, path) => {setReviewTarget(null);setReviewMode(false);navigateWorkspace(next,path)}} onLogout={logout}>
      <div style={{padding:'4px 20px',fontSize:11,background:'#f5ead2',color:'#654c15',fontWeight:700,display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}>STAGING · ข้อมูลจริง / ทดลองชั่วคราว {simulationDirty && ' · มีข้อมูลทดลอง'} <button type="button" disabled={refreshing} onClick={()=>void refresh()}>{refreshing?'กำลังโหลดข้อมูล':'คืนค่าข้อมูลจริง'}</button></div>
      {workspace === 'dashboard' && moduleTab==='payments' && <PaymentReviewCenter trackings={trackings} invoices={invoices} payments={payments} settings={settings} currentUser={currentUser} onSavePayment={savePayment} onGetSlip={getPaymentSlipUrl} onOpenBooking={id=>navigateWorkspace('tracking','/admin/bookings/'+encodeURIComponent(id))} onOpenInvoice={id=>navigateWorkspace('tracking','/admin/invoices/'+encodeURIComponent(id))}/>}
      {workspace === 'dashboard' && moduleTab!=='payments' && (reviewMode || moduleTab) && <ReviewHub key={moduleTab || 'all'} initialTab={moduleTab || 'bookings'} trackings={trackings} invoices={invoices} payments={payments} quotations={quotations} onRefresh={()=>void refresh()} onCreate={()=>navigateWorkspace(moduleTab==='quotations'?'front':'tracking',moduleTab==='quotations'?'/admin/quotations/new':'/admin/bookings/new')} onAgentRate={()=>navigateWorkspace('front','/admin/quotations/agent-rate')} onOpen={row=>{if(row.quotationId||row.receiptPaymentId){setSavedDocument(row);return;}if(row.invoiceId){navigateWorkspace('tracking','/admin/invoices/'+encodeURIComponent(row.invoiceId));return;}if(moduleTab==='payments'){navigateWorkspace('tracking','/admin/payments/'+encodeURIComponent(row.id));return;}if(row.trackingId)navigateWorkspace('tracking','/admin/bookings/'+encodeURIComponent(row.trackingId));}}/>}
      {workspace === 'dashboard' && !reviewMode && !moduleTab && <DesignerDashboard user={currentUser} trackings={trackings} quotations={quotations} onNavigate={path=>navigateWorkspace(workspaceFromPath(path),path)} onBooking={id=>navigateWorkspace('tracking','/admin/bookings/'+encodeURIComponent(id))}/>} 
      {workspace === 'front' && <FrontOffice key={currentPath} embedded initialAgentRate={currentPath.endsWith('/agent-rate')} onReturnToQuotations={()=>navigateWorkspace('dashboard','/admin/quotations')} settings={settings} packages={packages} currentUser={currentUser} onSaveQuotation={saveQuotation} onOpenDashboard={() => navigateWorkspace('dashboard')} onOpenTracking={() => navigateWorkspace('tracking')} onOpenAdmin={() => navigateWorkspace('admin')} onLogout={logout}/>} 
      {workspace === 'tourProgram' && <TourProgramBuilder currentUser={currentUser} trackings={trackings} programs={tourPrograms} attractions={tourAttractions} festivals={tourFestivals} onSave={saveTourProgram} onDelete={deleteTourProgram} onSaveAttraction={saveTourAttraction} onDeleteAttraction={deleteTourAttraction} onSaveFestival={saveTourFestival} onDeleteFestival={deleteTourFestival}/>} 
      {workspace === 'tracking' && detailRoute && detailId!=='new' && (detailRoute[1]==='bookings'?!trackings.some(t=>t.id===detailId):detailRoute[1]==='payments'?!paymentRoute||!trackings.some(t=>t.id===paymentRoute.trackingId):!invoices.some(i=>i.id===detailId&&trackings.some(t=>t.id===i.trackingId))) ? <section className="bo-list-page"><h1>ไม่พบรายการที่ต้องการ</h1><p>รายการอาจถูกลบหรือเป็นข้อมูลทดลองที่หมดอายุแล้ว</p><button type="button" className="bo-primary-btn" onClick={()=>navigateWorkspace('dashboard','/admin/'+detailRoute[1])}>กลับหน้ารายการ</button></section> : workspace === 'tracking' && <CustomerTrackingWorkspace key={currentPath} initialNewBooking={currentPath==='/admin/bookings/new'} initialTrackingId={trackingRouteId} initialInvoiceId={invoiceRouteId} initialPaymentTab={Boolean(paymentRoute)} initialPaymentId={paymentRoute?.id} onBookingBack={()=>navigateWorkspace('dashboard',detailRoute?.[1]==='payments'?'/admin/payments':'/admin/bookings')} onInvoiceBack={invoiceRouteId?()=>navigateWorkspace('dashboard','/admin/invoices'):undefined} settings={settings} packages={packages} users={users} currentUser={currentUser} trackings={trackings} invoices={invoices} payments={payments} quotations={quotations} onSaveQuotation={saveQuotation} onDeleteQuotation={deleteQuotation} onBack={() => navigateWorkspace('dashboard')} onOpenAdmin={() => navigateWorkspace('admin')} onLogout={logout} onSaveTracking={saveTracking} onDeleteTracking={deleteTracking} onSaveInvoice={saveInvoice} onDeleteInvoice={deleteInvoice} onSavePayment={savePayment} onDeletePayment={deletePayment} onUploadPaymentSlip={uploadPaymentSlip} onGetPaymentSlipUrl={getPaymentSlipUrl} onDeletePaymentSlip={deletePaymentSlip}/>} 
      {workspace === 'admin' && currentUser.role === 'admin' && <Admin
        key={currentPath} embedded settings={settings} hotels={hotels} packages={packages} users={users} trackings={trackings} invoices={invoices} payments={payments} currentUser={currentUser} mode={database.mode}
        onBack={() => navigateWorkspace('dashboard')} onOpenTracking={() => navigateWorkspace('tracking')} onLogout={logout} onRefresh={refresh}
        onSaveSettings={saveSettings} onUploadLogo={uploadLogo} onResetLogo={resetLogo} onSaveHotel={saveHotel} onDeleteHotel={deleteHotel}
        onSavePackage={savePackage} onDeletePackage={deletePackage} onCreateUser={createUser} onSaveUser={saveUser} onDeleteUser={deleteUser}
      />}
      {workspace === 'growth' && <GrowthWorkspace currentPath={currentPath} onNavigateTab={path=>navigateWorkspace('growth',path)} staging={true} currentUser={currentUser} packages={packages} trackings={trackings} quotations={quotations} onBack={() => navigateWorkspace('dashboard')} onLogout={logout}/>}
      
    </UnifiedBackOfficeShell>}
    {currentUser && settings && archivedQuote && <QuotationPreview open={true} onClose={()=>setSavedDocument(null)} result={archivedQuote.pricingResult} customer={{name:archivedQuote.customerName,phone:archivedQuote.phone,email:archivedQuote.email,invoiceAddress:archivedQuote.invoiceAddress,note:archivedQuote.note}} currentUser={{...currentUser,name:archivedQuote.createdByName || currentUser.name}} quotationNo={archivedQuote.quotationNo} issuedAt={archivedQuote.createdAt} onStartBooking={()=>void startBookingFromQuote(archivedQuote)} bookingActionLabel={archivedQuote.convertedTrackingId||trackings.some(t=>t.sourceQuotationId===archivedQuote.id)?'เปิดการจอง':'ยืนยันราคา → สร้างการจอง'} bookingActionDisabled={archivedQuote.status==='lost'}/>}
    {currentUser && settings && archivedReceipt && <Modal open={true} title="ใบเสร็จรับเงิน / Receipt" onClose={()=>setSavedDocument(null)} wide><SavedReceiptPreview receipt={archivedReceipt} settings={settings} onClose={()=>setSavedDocument(null)}/></Modal>}
    <ToastStack items={toasts} onDismiss={(id) => setToasts((list) => list.filter((item) => item.id !== id))}/>
  </>;
}
