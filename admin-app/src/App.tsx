import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, Plus, FileText, Calculator, ClipboardList, Megaphone, Settings2, Globe2 } from 'lucide-react';
import { database } from './db/database';
import { fetchProfile, isSupabaseConfigured, supabaseAuth } from './lib/supabase';
import { ActualPaymentDestination, PaymentAcknowledgement, CreateSystemUserInput, CustomerTracking, GlobalSettings, Hotel, PaymentInvoice, PaymentTransaction, QuotationRecord, TourAttraction, TourFestival, TourPackage, TourProgram, User } from './types';
import { Login } from './components/Login';
import { FrontOffice, QuotationPreview } from './components/FrontOffice';
import { Admin } from './components/Admin';
import { CustomerTrackingWorkspace, InvoicePreview, SavedReceiptPreview, clearStagingTrackingDrafts, bookingFromQuotation, getJourneyStage, stageLabel, nextRecommendedAction, workflowDeadline, confirmActualPaymentDestination, preparePaymentAcknowledgement, paymentTaxReviewReason } from './components/CustomerTracking';
import { makeId } from './utils/format';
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

type InvoiceCollectionActions={settings:GlobalSettings;currentUser:User;onSavePayment:(p:PaymentTransaction)=>Promise<void>;onSaveInvoice:(i:PaymentInvoice)=>Promise<void>;onSaveTracking:(t:CustomerTracking)=>Promise<void>;onUploadPaymentSlip:(trackingId:string,paymentId:string,file:File)=>Promise<{path:string;fileName:string;mimeType:string;size:number}>};
function InvoiceCustomerGroups({trackings,invoices,payments,onOpen,collection}:{trackings:CustomerTracking[];invoices:PaymentInvoice[];payments:PaymentTransaction[];onOpen:(row:ReviewRow)=>void;collection?:InvoiceCollectionActions}){
 const [collectId,setCollectId]=useState('');
 const [draft,setDraft]=useState({amount:'',paidAt:'',destination:'' as ActualPaymentDestination|'',reference:'',file:null as File|null});
 const [collectBusy,setCollectBusy]=useState(false);const collectLock=React.useRef(false);
 const [collectError,setCollectError]=useState('');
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
     return {i,title:title(i),live,amount,received,due,status,assumed,matched};
   }).sort((a,b)=>a.i.sequenceNumber-b.i.sequenceNumber||a.i.issueDate.localeCompare(b.i.issueDate));
   const unmatched=tx.filter(p=>p.invoiceId?!list.some(i=>i.id===p.invoiceId&&i.status!=='cancelled'):!(p.type==='ticket_deposit'&&list.filter(i=>i.installment==='deposit'&&i.status!=='cancelled').length===1)&&!(p.type==='package_balance'&&list.filter(i=>i.installment==='balance'&&i.status!=='cancelled').length===1)&&!(p.type==='full_payment'&&list.filter(i=>i.installment==='full'&&i.status!=='cancelled').length===1));
   const excess=docs.reduce((n,d)=>n+(d.live?Math.max(0,d.received-d.amount):0),0);
   return {id,booking,docs,excess,unmatched:unmatched.length,amount:docs.reduce((n,d)=>n+(d.live?d.amount:0),0),received:docs.reduce((n,d)=>n+d.received,0),due:docs.reduce((n,d)=>n+d.due,0),overdue:docs.some(d=>d.status==='overdue'),active:docs.some(d=>d.live),date:booking?.travelStartDate||'',name:booking?.customerName||'ไม่พบข้อมูลลูกค้าที่เชื่อมโยง'};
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
 const chosenGroup=groups.find(g=>g.docs.some(d=>d.i.id===collectId));
 const chosen=chosenGroup?.docs.find(d=>d.i.id===collectId);
 const needsReview=(g:typeof groups[number])=>g.excess>0.01||g.unmatched>0||g.docs.some(d=>d.assumed);
 const closed=(g:typeof groups[number])=>!g.booking||g.booking.status==='lost'||g.booking.status==='completed'||Boolean(g.booking.closedAt);
 const openCollection=(d:(typeof groups)[number]['docs'][number])=>{setDraft({amount:d.due.toFixed(2),paidAt:today,destination:'',reference:'',file:null});setCollectError('');setCollectId(d.i.id)};
 async function saveCollection(){
  if(!collection||!chosen||!chosenGroup?.booking||collectLock.current||needsReview(chosenGroup)||closed(chosenGroup)||!chosen.live)return;
  const amount=Math.round(Number(draft.amount)*100)/100;
  if(!Number.isFinite(amount)||amount<=0||amount>chosen.due+0.001||!draft.paidAt||draft.paidAt>today||!draft.destination){setCollectError('กรุณาระบุยอดจริงไม่เกินยอดค้าง วันที่รับเงิน และบัญชีรับเงินจริง');return;}
  if(draft.file&&(!['image/png','image/jpeg','image/webp','application/pdf'].includes(draft.file.type)||draft.file.size>10*1024*1024)){setCollectError('สลิปต้องเป็น PNG, JPG, WEBP หรือ PDF ไม่เกิน 10 MB');return;}
  const booking=chosenGroup.booking,invoice=chosen.i;
  const type:PaymentTransaction['type']=invoice.installment==='deposit'?'ticket_deposit':invoice.installment==='balance'?'package_balance':invoice.installment==='full'?'full_payment':'supplemental';
  if(payments.some(p=>p.trackingId===booking.id&&p.paidAt===draft.paidAt&&Math.abs(p.amount-amount)<0.005&&(p.reference||'').trim()===draft.reference.trim())){if(!window.confirm('พบรายการวันที่และยอดตรงกัน กรุณาตรวจสอบว่าไม่ใช่การบันทึกซ้ำ ต้องการบันทึกต่อหรือไม่?'))return;}
  const reason=paymentTaxReviewReason(invoice,draft.destination);
  if(reason&&!window.confirm(reason+'\nบันทึกตามหลักฐานจริงโดยไม่เปลี่ยนยอด Invoice?'))return;
  const confirmation=confirmActualPaymentDestination(draft.destination,collection.settings,collection.currentUser,true);
  if(!confirmation)return;
  collectLock.current=true;setCollectBusy(true);setCollectError('');
  try{
   const now=new Date().toISOString(),id=makeId('pay');
   const slip=draft.file?await collection.onUploadPaymentSlip(booking.id,id,draft.file):{path:'',fileName:'',mimeType:'',size:0};
   const payment:PaymentTransaction={id,trackingId:booking.id,invoiceId:invoice.id,type,amount,paidAt:draft.paidAt,reference:draft.reference.trim(),note:'',paymentConfirmation:confirmation,slipPath:slip.path,slipFileName:slip.fileName,slipMimeType:slip.mimeType,slipSize:slip.size,createdAt:now,updatedAt:now};
   const complete=chosen.received+amount>=invoice.amount-0.005;
   const updated:PaymentInvoice={...invoice,status:complete?'paid':'invoiced',paidAt:complete?draft.paidAt:'',updatedAt:now};
   const projectedInvoices=invoices.map(i=>i.id===invoice.id?updated:i),projectedPayments=[...payments,payment];
   const settled=(d:(typeof groups)[number]['docs'][number])=>d.i.id===invoice.id?complete:d.live&&d.due<0.01&&!d.assumed;
   const main=chosenGroup.docs.find(d=>d.live&&(d.i.installment==='balance'||d.i.installment==='full'));
   const service=chosenGroup.docs.filter(d=>d.live&&d.i.documentData?.agentVatMode==='service_split_invoice');
   const collectionComplete=Boolean(main&&settled(main)&&service.every(settled));
   let next:CustomerTracking={...booking,updatedAt:now};
   if(invoice.installment==='deposit'||invoice.installment==='full'){next={...next,depositStatus:complete?'paid':'invoiced',firstPaymentReceivedAt:complete?(booking.firstPaymentReceivedAt||draft.paidAt):'',nextActionDueDate:complete?'':invoice.dueDate};}
   if(invoice.installment==='balance'||invoice.installment==='full'||invoice.documentData?.agentVatMode==='service_split_invoice'){next={...next,balanceStatus:collectionComplete?'paid':'invoiced',fullPaymentReceivedAt:collectionComplete?(booking.fullPaymentReceivedAt||draft.paidAt):'',nextActionDueDate:collectionComplete?'':invoice.dueDate};}
   next={...next,nextAction:nextRecommendedAction(next,true,projectedInvoices,projectedPayments),nextActionDueDate:workflowDeadline(next,projectedInvoices,projectedPayments)};
   await collection.onSavePayment(payment);await collection.onSaveInvoice(updated);await collection.onSaveTracking(next);
   setCollectId('');
  }catch(e){setCollectError('บันทึกไม่สำเร็จ กรุณาตรวจสอบประวัติรับเงินก่อนลองอีกครั้ง: '+(e instanceof Error?e.message:''));}finally{collectLock.current=false;setCollectBusy(false);}
 }
 return <div className="bo-list-page"><style>{`
 .invoice-group-stack{display:grid;gap:14px}.invoice-customer-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;padding:16px 18px}.invoice-customer-name{font-size:17px;font-weight:600;color:#48382a;overflow-wrap:anywhere}.invoice-meta{font-size:12px;color:#82776b;margin-top:4px;line-height:1.6}.invoice-group-totals{display:flex;flex-wrap:wrap;gap:20px}.invoice-group-totals span{display:block;font-size:11px;color:#82776b}.invoice-group-totals strong{font-size:14px;white-space:nowrap}.invoice-doc-list{padding:0 14px 14px}.invoice-doc-row{display:grid;grid-template-columns:minmax(180px,1.6fr) minmax(90px,.8fr) minmax(90px,.8fr) minmax(90px,.8fr) minmax(115px,1fr) auto;gap:12px;align-items:center;padding:12px 8px;border-top:1px solid #e6dccd;font-size:12px}.invoice-doc-row .money-label{font-size:10px;color:#82776b;display:block}.invoice-doc-row .money-value{white-space:nowrap;font-weight:500}.invoice-doc-row button{justify-self:end}.invoice-doc-actions{display:flex;flex-direction:column;align-items:stretch;gap:6px;min-width:115px}.invoice-doc-actions button{width:100%;white-space:normal}.invoice-collect-form{display:grid;gap:14px;padding:4px}.invoice-collect-form label{display:grid;gap:6px;font-size:13px}.invoice-collect-form input,.invoice-collect-form select{min-height:40px;border:1px solid #d9cfbd;border-radius:8px;padding:8px;max-width:100%;width:100%;box-sizing:border-box}.invoice-customer-card{padding:0!important;overflow:hidden}.invoice-doc-row.cancelled{opacity:.65}.invoice-note{font-size:11px;color:#82776b;padding:0 18px 12px}.invoice-customer-head .ghost-button{min-height:32px;padding:5px 10px}@media(max-width:1000px){.invoice-doc-row{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.invoice-doc-row .invoice-doc-title{grid-column:1/-1}.invoice-doc-row button{grid-column:auto;justify-self:start}}@media(max-width:500px){.invoice-customer-head{padding:12px}.invoice-group-totals{gap:12px}.invoice-doc-row{grid-template-columns:repeat(2,minmax(0,1fr))}.invoice-doc-list{padding:0 8px 8px}.invoice-doc-row .money-value{white-space:normal}}
 `}</style><header className="bo-page-header"><div><h1 className="bo-page-title">ใบแจ้งหนี้ตามลูกค้า</h1><p style={{fontSize:13,color:'#82776b',margin:'6px 0 0'}}>แยกตาม Booking · เห็นเอกสารทุกงวดของทริปเดียวกัน</p></div></header>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:12,marginBottom:16}}>{counts.map(([key,label,n])=><button key={key} type="button" className="bo-section-card" style={{padding:'14px 16px',textAlign:'left',borderColor:filter===key?'#b18d51':undefined}} onClick={()=>setFilter(String(key))}><span style={{display:'block',fontSize:12,color:'#82776b'}}>{label}</span><strong style={{fontSize:24}}>{n}</strong><span style={{fontSize:11,color:'#82776b'}}> Booking</span></button>)}</div>
 <section className="bo-section-card" style={{marginBottom:14,padding:12}}><div className="bo-list-card-toolbar" style={{margin:0}}><label className="bo-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ค้นหาชื่อลูกค้า, PNR, โปรแกรม, เลข Invoice / QT"/></label><div className="bo-filter-chips">{[['outstanding','รอรับชำระ'],['overdue','เกินกำหนด'],['paid','ชำระครบ'],['cancelled','มีเอกสารยกเลิก'],['all','ทั้งหมด']].map(([key,label])=><button type="button" key={key} className={filter===key?'active':''} onClick={()=>setFilter(key)}>{label}</button>)}</div></div></section>
 <div className="invoice-group-stack">{selected.map(g=><section key={g.id} className="bo-section-card invoice-customer-card"><header className="invoice-customer-head"><div style={{minWidth:0,flex:'1 1 240px'}}><div className="invoice-customer-name">{g.name}</div><div className="invoice-meta">{g.booking?.packageName||'ไม่ระบุโปรแกรม'} · {g.date?boDate(g.date):'ไม่ระบุวันเดินทาง'}{g.booking?.sourceQuotationNo?' · '+g.booking.sourceQuotationNo:''}{g.booking?.flightPnr?' · PNR '+g.booking.flightPnr:''}</div><div className="invoice-meta">{g.docs.length} ใบ · {g.booking?.channel==='agent'?'Agent':g.booking?'Normal':'ไม่ทราบประเภท'}</div></div><div className="invoice-group-totals"><div><span>ยอดใบแจ้งหนี้ที่ไม่ยกเลิก</span><strong>{money(g.amount)}</strong></div><div><span>รับแล้วตามเอกสาร</span><strong style={{color:'#187052'}}>{money(g.received)}</strong></div><div><span>คงเหลือตามเอกสาร</span><strong style={{color:g.due>=0.01?'#a23e32':'#187052'}}>{money(g.due)}</strong></div></div><button type="button" className="ghost-button" aria-expanded={expanded[g.id]!==false} onClick={()=>setExpanded(v=>({...v,[g.id]:v[g.id]===false}))}>{expanded[g.id]===false?'แสดงเอกสาร':'ย่อเอกสาร'}</button></header>
 {expanded[g.id]!==false&&<div className="invoice-doc-list">{g.docs.filter(d=>filter==='cancelled'?!d.live:true).map(d=><div key={d.i.id} className={'invoice-doc-row '+(!d.live?'cancelled':'')}><div className="invoice-doc-title" style={{minWidth:0}}><strong style={{fontSize:13,overflowWrap:'anywhere'}}>{d.title}</strong><div className="invoice-meta" style={{overflowWrap:'anywhere'}}>{d.i.invoiceNo}{d.i.vatEnabled?' · VAT':''}</div></div><div><span className="money-label">ยอดเอกสาร</span><span className="money-value">{money(d.amount)}</span></div><div><span className="money-label">รับแล้ว</span><span className="money-value">{d.live?money(d.received):'—'}{d.assumed?' *':''}</span></div><div><span className="money-label">คงเหลือ</span><span className="money-value">{d.live?money(d.due):'—'}</span></div><div><BoTag value={d.status} label={d.status==='partial'?'ชำระบางส่วน':undefined}/><div className="invoice-meta">{d.i.dueDate?'ครบกำหนด '+boDate(d.i.dueDate):'ไม่ระบุกำหนด'}</div></div><div className="invoice-doc-actions">{d.live&&d.due>=0.01&&g.booking&&collection&&<button type="button" className="bo-primary-btn" style={{minHeight:36,padding:'8px 10px'}} onClick={()=>needsReview(g)||closed(g)?onOpen({id:g.id,ref:d.i.invoiceNo,customer:g.name,detail:d.title,date:d.i.issueDate,status:d.i.status,trackingId:g.id}):openCollection(d)}>{needsReview(g)||closed(g)?'ตรวจสอบยอด':'บันทึกรับชำระ'}</button>}<button type="button" className="bo-secondary-btn" style={{minHeight:32,padding:'7px 10px'}} disabled={!g.booking} onClick={()=>onOpen({id:d.i.id,ref:d.i.invoiceNo,customer:g.name,detail:d.title,date:d.i.issueDate,status:d.i.status,invoiceId:d.i.id,trackingId:g.id})}>เปิดใบแจ้งหนี้</button></div></div>)}</div>}
 {g.excess>0.01&&<div className="invoice-note" style={{color:"#a23e32"}}>มีเงินรับเกินยอดรายเอกสาร {money(g.excess)} กรุณาตรวจสอบการจัดสรรเงินก่อนบันทึกรับเพิ่ม · ไม่โยกยอดอัตโนมัติ</div>}{g.unmatched>0&&<div className="invoice-note">มีรายการรับชำระ/คืนเงิน {g.unmatched} รายการที่ยังไม่ได้เชื่อมกับใบแจ้งหนี้ กรุณาตรวจใน Booking ก่อนสรุปยอด</div>}{g.docs.some(d=>d.assumed)&&<div className="invoice-note">* อ้างอิงสถานะชำระแล้วของเอกสารเดิม ไม่พบรายการรับชำระที่เชื่อมโยง</div>}</section>)}
 {!selected.length&&<section className="bo-section-card" style={{textAlign:'center',padding:30}}>ไม่พบใบแจ้งหนี้ในหมวดนี้</section>}</div>
 {chosen&&chosenGroup&&<Modal open={true} title="บันทึกรับชำระตาม Invoice" onClose={()=>{if(!collectLock.current)setCollectId('')}}><div className="invoice-collect-form"><div><strong>{chosenGroup.name}</strong><div className="invoice-meta">{chosen.title} · {chosen.i.invoiceNo}</div></div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',gap:8}}>{[['ยอด Invoice (รวม VAT ถ้ามี)',chosen.amount],['รับแล้ว',chosen.received],['คงเหลือ',chosen.due]].map(([label,n])=><div key={String(label)} style={{padding:12,borderRadius:8,background:'#f6f3ec'}}><small>{label}</small><div><b>{money(Number(n))}</b></div></div>)}</div><div className="invoice-meta">VAT ตามเอกสาร: {money(Number(chosen.i.vatAmount||0))} · บัญชีใน Invoice: {chosen.i.paymentAccountType==='company'?'บริษัท':'เจ้านาย'}</div><label>ยอดรับจริง (บาท) *<input type="number" min="0.01" max={chosen.due} step="0.01" disabled={collectBusy} value={draft.amount} onChange={e=>setDraft(v=>({...v,amount:e.target.value}))}/></label><label>วันที่รับชำระ *<input type="date" max={today} disabled={collectBusy} value={draft.paidAt} onChange={e=>setDraft(v=>({...v,paidAt:e.target.value}))}/></label><label>บัญชีรับเงินจริง *<select disabled={collectBusy} value={draft.destination} onChange={e=>setDraft(v=>({...v,destination:e.target.value as ActualPaymentDestination|''}))}><option value="">เลือกจากหลักฐานจริง</option><option value="company_transfer">บัญชีบริษัท</option><option value="owner_transfer">บัญชีเจ้านาย</option><option value="card_or_other">บัตร / อื่น ๆ</option></select></label>{draft.destination&&paymentTaxReviewReason(chosen.i,draft.destination)&&<div style={{color:'#a23e32',fontSize:12}}>{paymentTaxReviewReason(chosen.i,draft.destination)}</div>}<label>เลขอ้างอิง / ผู้ชำระ<input disabled={collectBusy} value={draft.reference} onChange={e=>setDraft(v=>({...v,reference:e.target.value}))}/></label><label>แนบสลิป (ไม่เกิน 10 MB)<input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={collectBusy} onChange={e=>setDraft(v=>({...v,file:e.target.files?.[0]||null}))}/></label>{collectError&&<div role="alert" style={{color:'#a23e32'}}>{collectError}</div>}<div style={{display:'flex',justifyContent:'flex-end',gap:8,flexWrap:'wrap'}}><button type="button" className="bo-secondary-btn" disabled={collectBusy} onClick={()=>setCollectId('')}>ยกเลิก</button><button type="button" className="bo-primary-btn" disabled={collectBusy||needsReview(chosenGroup)||closed(chosenGroup)||!draft.destination||!draft.paidAt||!(Number(draft.amount)>0)||Number(draft.amount)>chosen.due} onClick={()=>void saveCollection()}>{collectBusy?'กำลังบันทึก':'ยืนยันบันทึกรับชำระ'}</button></div></div></Modal>}</div>;
}


function PaymentReviewCenter({trackings,invoices,payments,settings,currentUser,onSavePayment,onSaveInvoice,onSaveTracking,onGetSlip,onOpenBooking}:{trackings:CustomerTracking[];invoices:PaymentInvoice[];payments:PaymentTransaction[];settings:GlobalSettings;currentUser:User;onSavePayment:(p:PaymentTransaction)=>Promise<void>;onGetSlip:(path:string)=>Promise<string>;onOpenBooking:(id:string)=>void;onSaveInvoice:(i:PaymentInvoice)=>Promise<void>;onSaveTracking:(t:CustomerTracking)=>Promise<void>}){
 const {language}=useI18n();const th=language==='th';
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[page,setPage]=useState(1);
 const [drafts,setDrafts]=useState<Record<string,ActualPaymentDestination|''>>({});
 const [busy,setBusy]=useState('');const lock=React.useRef(false);
 const [receipt,setReceipt]=useState<PaymentAcknowledgement|null>(null);
 const [selectedId,setSelectedId]=useState('');
 const [previewInvoiceId,setPreviewInvoiceId]=useState('');
 const previewInvoice=invoices.find(i=>i.id===previewInvoiceId);
 const previewBooking=previewInvoice&&trackings.find(t=>t.id===previewInvoice.trackingId);
 const [period,setPeriod]=useState('all');
 const [accountFilter,setAccountFilter]=useState('all');
 const [editingAccount,setEditingAccount]=useState(false);
 const byId=new Map(trackings.map(t=>[t.id,t]));
 const invById=new Map(invoices.map(i=>[i.id,i]));
 const money=(v:number)=>'฿'+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const labels:Record<string,string>={ticket_deposit:'ค่าตั๋ว / Invoice 1',package_balance:'ค่าแพ็กเกจ / Invoice 2',full_payment:'Full Payment',supplemental:'รายการเพิ่มเติม',refund:'คืนเงิน',other:'อื่น ๆ'};
 const accounts:Record<string,string>={owner_transfer:'บัญชีเจ้านาย',company_transfer:'บัญชีบริษัท',card_or_other:'บัตร / ช่องทางอื่น'};
 const verified=(p:PaymentTransaction)=>Boolean(p.paymentConfirmation?.confirmedAt&&accounts[p.paymentConfirmation.destination]);
 const rows=payments.map(p=>{const booking=byId.get(p.trackingId);const kind=p.type==='ticket_deposit'?'deposit':p.type==='package_balance'?'balance':p.type==='full_payment'?'full':null;const candidates=kind?invoices.filter(i=>i.trackingId===p.trackingId&&i.installment===kind&&i.status!=='cancelled'):[];const linked=invById.get(p.invoiceId);const invoice=p.invoiceId?(linked?.trackingId===p.trackingId?linked:undefined):candidates.length===1?candidates[0]:undefined;const ack=p.paymentConfirmation?.acknowledgement;const taxReview=paymentTaxReviewReason(invoice,p.paymentConfirmation?.destination);const canIssue=Boolean(booking&&!ack&&!taxReview&&preparePaymentAcknowledgement(p,booking,invoices,th,false,true));return {p,booking,invoice,ack,canIssue,taxReview,verified:verified(p)};});
 const periods=Array.from(new Set(rows.map(r=>r.p.paidAt?.slice(0,7)).filter(v=>v&&/^\d{4}-\d{2}$/.test(v)))).sort().reverse();
 const periodRows=rows.filter(r=>period==='all'||r.p.paidAt?.startsWith(period));
 const accountOf=(r:typeof rows[number])=>r.verified?r.p.paymentConfirmation!.destination:'unverified';
 const signed=(r:typeof rows[number])=>(r.p.type==='refund'?-1:1)*Math.abs(Number(r.p.amount)||0);
 const total=(rs:typeof rows)=>rs.reduce((n,r)=>n+Math.round(signed(r)*100),0)/100;
 const matches=(r:typeof rows[number])=>[r.booking?.customerName,r.booking?.packageName,r.booking?.flightPnr,r.booking?.sourceQuotationNo,r.invoice?.invoiceNo,r.p.reference,r.p.note,r.p.slipFileName,r.ack?.number,labels[r.p.type],accounts[r.p.paymentConfirmation?.destination||'']].join(' ').toLowerCase().includes(query.trim().toLowerCase());
 const filtered=periodRows.filter(r=>(accountFilter==='all'||accountOf(r)===accountFilter)&&matches(r)&&(filter==='pending'?!r.verified:filter==='receipt'?r.canIssue:filter==='verified'?r.verified:filter==='missing'?!r.p.slipPath:true)).sort((a,b)=>(b.p.paidAt||'').localeCompare(a.p.paidAt||'')||(b.p.createdAt||'').localeCompare(a.p.createdAt||''));
 const pages=Math.max(1,Math.ceil(filtered.length/15)),activePage=Math.min(page,pages);
 const scoped=periodRows.filter(r=>(accountFilter==='all'||accountOf(r)===accountFilter)&&matches(r));
 const counts=[['all','ทั้งหมด',scoped.length],['pending','รอยืนยันบัญชี',scoped.filter(r=>!r.verified).length],['receipt','รอออกใบเสร็จ',scoped.filter(r=>r.canIssue).length],['verified','ยืนยันบัญชีแล้ว',scoped.filter(r=>r.verified).length],['missing','ไม่มีสลิป',scoped.filter(r=>!r.p.slipPath).length]];
 const chosen=rows.find(r=>r.p.id===selectedId);
 const openDetail=(id:string)=>{setSelectedId(id);setEditingAccount(false);setDrafts(v=>({...v,[id]:''}));};
 const closeDetail=()=>{if(!lock.current){setSelectedId('');setEditingAccount(false)}};
 const run=async(id:string,work:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(id);try{await work()}catch(e){window.alert(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ')}finally{lock.current=false;setBusy('')}};
 const confirm=(p:PaymentTransaction)=>{const destination=drafts[p.id];if(!destination||p.paymentConfirmation?.acknowledgement)return;const reason=paymentTaxReviewReason(rows.find(r=>r.p.id===p.id)?.invoice,destination);if(reason&&!window.confirm(reason+'\nยืนยันตามหลักฐานจริงโดยไม่แก้ยอด Invoice?'))return;const confirmation=confirmActualPaymentDestination(destination,settings,currentUser,th);if(!confirmation)return;void run(p.id,async()=>{await onSavePayment({...p,paymentConfirmation:confirmation,updatedAt:new Date().toISOString()});setDrafts(v=>({...v,[p.id]:''}));setEditingAccount(false)})};
 const viewSlip=(p:PaymentTransaction)=>{if(!p.slipPath||lock.current)return;const win=window.open('','_blank');if(!win){window.alert('กรุณาอนุญาต Pop-up เพื่อเปิดสลิป');return;}void run(p.id,async()=>{try{const url=await onGetSlip(p.slipPath);win.opener=null;win.location.href=url;}catch(e){win.close();throw e;}})};
 const issue=(r:typeof rows[number])=>{if(r.ack){setSelectedId('');setReceipt(r.ack);return;}if(!r.booking||!r.canIssue)return;const ack=preparePaymentAcknowledgement(r.p,r.booking,invoices,th);if(!ack)return;void run(r.p.id,async()=>{await onSavePayment({...r.p,paymentConfirmation:{...r.p.paymentConfirmation!,acknowledgement:ack},updatedAt:new Date().toISOString()});setSelectedId('');setReceipt(ack)})};
 const statusText=(r:typeof rows[number])=>r.taxReview?'ตรวจสอบ VAT / บัญชี':r.ack?'ออกใบเสร็จแล้ว':!r.verified?'รอยืนยันบัญชี':r.canIssue?'รอออกใบเสร็จ':'ยืนยันบัญชีแล้ว';
 const statusTone=(r:typeof rows[number])=>r.taxReview||!r.verified||r.canIssue?'wait':'ok';
 const accountCards=[{id:'company_transfer',label:'บัญชีบริษัท',tone:'company'},{id:'owner_transfer',label:'บัญชีเจ้านาย',tone:'owner'},{id:'card_or_other',label:'บัตร / อื่น ๆ',tone:'other'},{id:'unverified',label:'ยังไม่ยืนยันบัญชี',tone:'wait'}].map(a=>({...a,rows:periodRows.filter(r=>accountOf(r)===a.id)}));
 return <div className="bo-list-page bo-finance-review"><style>{`
 .bo-finance-review{min-width:0}.bf-summary{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,2fr);gap:14px;margin-bottom:18px}.bf-total{background:#403629;color:#fff;border-radius:12px;padding:20px;display:flex;flex-direction:column;justify-content:space-between;gap:12px}.bf-total small{color:#e6dac7;font-size:12px}.bf-total strong{font-size:clamp(23px,2.4vw,33px);font-weight:650;overflow-wrap:anywhere}.bf-total-lines{display:flex;flex-wrap:wrap;gap:14px;font-size:12px}.bf-total-lines b{display:block;font-size:14px;color:#fff}.bf-accounts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.bf-account{border:1px solid #e1d9cb;border-radius:10px;padding:12px 14px;text-align:left;min-width:0;background:white;cursor:pointer;border-left:4px solid #9b978d}.bf-account.company{border-left-color:#41668e;background:#f3f7fc}.bf-account.owner{border-left-color:#b18d51;background:#fbf6e9}.bf-account.wait{border-left-color:#c18b30;background:#fff8ed}.bf-account.active{outline:2px solid #59483b;outline-offset:1px}.bf-account small{display:block;font-size:12px;color:#6e665a}.bf-account strong{display:block;font-size:19px;margin:5px 0;color:#3b332a;overflow-wrap:anywhere}.bf-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 16px}.bf-toolbar .bo-search{flex:1 1 240px;min-width:0}.bf-toolbar select,.bf-period select,.bf-detail select{min-height:40px;border:1px solid #d9cfbd;border-radius:8px;background:white;padding:7px 12px;max-width:100%}.bf-period{display:flex;gap:8px;align-items:center;font-size:13px;flex-wrap:wrap}.bf-tabs{display:flex;gap:4px;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid #e6dccd}.bf-tab{background:transparent;border:0;border-radius:7px;color:#6c6257;padding:9px 12px;cursor:pointer;font-size:13px;font-weight:500}.bf-tab.active{background:#59483b;color:white}.bf-tab span{margin-left:5px;font-size:11px;opacity:.85}.bf-list{width:100%;border-collapse:collapse;font-size:13px;table-layout:auto}.bf-list th{text-align:left;color:#6d6457;font-size:12px;background:#f5f2eb;white-space:nowrap;padding:11px 14px;font-weight:600}.bf-list td{padding:13px 14px;border-bottom:1px solid #ebe5da;vertical-align:middle;overflow-wrap:anywhere}.bf-list tr:last-child td{border-bottom:0}.bf-list tbody tr:hover{background:#faf8f3}.bf-list .bf-number{text-align:right;white-space:nowrap;font-weight:650;font-variant-numeric:tabular-nums}.bf-name{font-weight:600;color:#3b332a;font-size:14px}.bf-sub{display:block;color:#82776b;font-size:11px;line-height:1.5;margin-top:4px;overflow-wrap:anywhere}.bf-status{display:inline-flex;gap:5px;align-items:center;font-size:11px;font-weight:600;border-radius:6px;padding:5px 8px;white-space:normal}.bf-status.ok{color:#236144;background:#e7f2ea}.bf-status.wait{color:#875613;background:#fff0d4}.bf-account-label{font-size:12px;font-weight:500}.bf-account-label.company_transfer{color:#234f83}.bf-account-label.owner_transfer{color:#80612d}.bf-account-label.unverified{color:#875613}.bf-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;border-radius:7px;padding:7px 12px;font-size:13px;font-weight:600;border:1px solid #d9cfbd;background:white;color:#59483b;cursor:pointer;white-space:normal}.bf-btn.main{background:#59483b;color:white;border-color:#59483b}.bf-btn.doc{background:#e8f3ed;color:#235e44;border-color:#a7ceb6}.bf-btn:disabled{opacity:.5;cursor:not-allowed}.bf-detail{display:grid;gap:14px;padding:4px;min-width:0}.bf-detail-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.bf-detail-info{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.bf-detail-info>div,.bf-detail-panel{border:1px solid #e6dccd;padding:12px;border-radius:9px;min-width:0;background:#faf8f3}.bf-detail-panel h3{font-size:14px;margin:0 0 10px}.bf-detail-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}.bf-detail-amount{font-size:25px;font-weight:650;color:#315f50}.bf-detail label{display:block;font-size:12px;color:#6d6457;margin-bottom:6px}.bf-detail select{width:100%}.bf-empty{text-align:center;padding:32px;color:#82776b}.bf-mobile-label{display:none}
 @media(max-width:1050px){.bf-summary{grid-template-columns:1fr}.bf-list th,.bf-list td{padding:10px 8px}}
 @media(max-width:850px){.bf-list,.bf-list tbody{display:block}.bf-list thead{display:none}.bf-list tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;padding:12px;border-bottom:1px solid #e6dccd}.bf-list td{display:block;border:0;padding:3px;white-space:normal!important;text-align:left!important}.bf-list td:first-child,.bf-list td:last-child{grid-column:1/-1}.bf-mobile-label{display:block;font-size:10px;color:#82776b;margin-bottom:4px}.bf-list td:last-child .bf-btn{width:100%}.bf-accounts{gap:8px}.bf-account{padding:10px}.bf-account strong{font-size:16px}}
 `}</style>
 <header className="bo-page-header"><div><h1 className="bo-page-title">รับชำระเงิน</h1><p style={{fontSize:13,color:'#82776b',margin:'6px 0 0'}}>ภาพรวมเงินรับจริงและรายการที่ต้องตรวจสอบ</p></div><label className="bf-period">ช่วงวันที่รับชำระ <select value={period} onChange={e=>{setPeriod(e.target.value);setPage(1)}}><option value="all">ทุกช่วงเวลา</option>{periods.map(p=><option key={p} value={p}>{new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric',timeZone:'Asia/Bangkok'}).format(new Date(p+'-01T12:00:00Z'))}</option>)}</select></label></header>
 <div className="bf-summary"><section className="bf-total"><div><small>เงินรับสุทธิทุกบัญชี</small><strong style={{display:'block',margin:'7px 0'}}>{money(total(periodRows))}</strong><small>{periodRows.length} รายการ · ตามวันที่รับชำระ</small></div><div className="bf-total-lines"><div>รับชำระ<b>{money(total(periodRows.filter(r=>r.p.type!=='refund')))}</b></div><div>คืนเงิน<b>{money(Math.abs(total(periodRows.filter(r=>r.p.type==='refund'))))}</b></div></div></section><div className="bf-accounts">{accountCards.map(a=><button type="button" key={a.id} className={'bf-account '+a.tone+(accountFilter===a.id?' active':'')} aria-pressed={accountFilter===a.id} onClick={()=>{setAccountFilter(v=>v===a.id?'all':a.id);setFilter('all');setPage(1)}}><small>{a.label}</small><strong>{money(total(a.rows))}</strong><small>{a.rows.length} รายการ</small></button>)}</div></div>
 <section className="bo-section-card" style={{padding:0,minWidth:0,overflow:'hidden'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10,padding:'16px 16px 4px'}}><strong style={{fontSize:16}}>รายการรับชำระ</strong><small style={{color:'#82776b'}}>ยอดตามธุรกรรม ไม่ใช่ยอดขายหรือกำไร</small></div><div className="bf-tabs">{counts.map(([key,label,count])=><button type="button" key={key} className={'bf-tab '+(filter===key?'active':'')} aria-pressed={filter===key} onClick={()=>{setFilter(String(key));setPage(1)}}>{label}<span>{count}</span></button>)}</div>
 <div className="bf-toolbar"><label className="bo-search"><Search size={16}/><input aria-label="ค้นหารายการรับชำระ" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder="ค้นหาชื่อลูกค้า / Invoice / PNR"/></label><select aria-label="บัญชีรับเงิน" value={accountFilter} onChange={e=>{setAccountFilter(e.target.value);setPage(1)}}><option value="all">ทุกบัญชี</option>{accountCards.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select><small>{filtered.length} รายการ</small></div>
 <table className="bf-list"><thead><tr><th>ลูกค้า / รายการ</th><th>วันที่รับชำระ</th><th style={{textAlign:'right'}}>ยอดเงิน</th><th>บัญชีรับเงินจริง</th><th>สถานะ</th><th>ดำเนินการ</th></tr></thead><tbody>{filtered.slice((activePage-1)*15,activePage*15).map(r=><tr key={r.p.id}><td><div className="bf-name">{r.booking?.customerName||r.ack?.customerName||'ไม่พบข้อมูลลูกค้า'}</div><span className="bf-sub">{labels[r.p.type]||r.p.type} · {r.invoice?.invoiceNo||'ไม่พบเลข Invoice'}</span></td><td><span className="bf-mobile-label">วันที่รับชำระ</span>{boDate(r.p.paidAt)}</td><td className="bf-number" style={{color:r.p.type==='refund'?'#a23e32':'#315f50'}}><span className="bf-mobile-label">ยอดเงิน</span>{money(signed(r))}</td><td><span className="bf-mobile-label">บัญชีรับเงินจริง</span><span className={'bf-account-label '+accountOf(r)}>{r.verified?accounts[r.p.paymentConfirmation!.destination]:'ยังไม่ยืนยัน'}</span></td><td><span className={'bf-status '+statusTone(r)}>{statusText(r)}</span>{!r.p.slipPath&&<span className="bf-sub">ไม่มีสลิป</span>}</td><td><button type="button" className={'bf-btn '+(!r.verified||r.canIssue?'main':'')} onClick={()=>openDetail(r.p.id)}>{!r.verified?'ตรวจสอบ':r.canIssue?'ออกใบเสร็จ':'ดูรายละเอียด'}</button></td></tr>)}</tbody></table>{!filtered.length&&<div className="bf-empty">ไม่พบรายการในหมวดนี้</div>}
 <div className="bo-pagination" style={{padding:14}}><span>{filtered.length?((activePage-1)*15+1)+'–'+Math.min(activePage*15,filtered.length):'0'} / {filtered.length} รายการ</span><div><button type="button" disabled={activePage<=1} onClick={()=>setPage(activePage-1)}>ก่อนหน้า</button> {activePage} / {pages} <button type="button" disabled={activePage>=pages} onClick={()=>setPage(activePage+1)}>ถัดไป</button></div></div></section>
 {chosen&&!receipt&&!previewInvoiceId&&<Modal open={true} title="รายละเอียดการรับชำระ" onClose={closeDetail} wide><div className="bf-detail"><div className="bf-detail-head"><div><div className="bf-name">{chosen.booking?.customerName||chosen.ack?.customerName||'ไม่พบข้อมูลลูกค้า'}</div><span className="bf-sub">{chosen.booking?.packageName||'—'}</span><span className="bf-sub">{labels[chosen.p.type]} · {chosen.invoice?.invoiceNo||'ไม่พบเลข Invoice'}</span></div><div><div className="bf-detail-amount">{money(signed(chosen))}</div><span className={'bf-status '+statusTone(chosen)}>{statusText(chosen)}</span></div></div>
 <div className="bf-detail-info"><div><small>วันที่รับชำระ</small><div>{boDate(chosen.p.paidAt)}</div></div><div><small>บัญชีรับเงินจริง</small><div><b>{chosen.verified?accounts[chosen.p.paymentConfirmation!.destination]:'ยังไม่ยืนยัน'}</b></div></div><div><small>เลขอ้างอิง / หมายเหตุ</small><div>{chosen.p.reference||chosen.p.note||'—'}</div></div></div>
 <section className="bf-detail-panel"><h3>1. ตรวจหลักฐานการชำระ</h3>{chosen.p.slipPath?<button type="button" className="bf-btn" disabled={Boolean(busy)} onClick={()=>viewSlip(chosen.p)}><FileText size={16}/>ดูสลิปการโอน</button>:<p>ยังไม่มีสลิปแนบ กรุณาตรวจสอบหลักฐานก่อนยืนยันบัญชี</p>}<span className="bf-sub">{chosen.p.slipFileName||''}</span></section>
 <section className="bf-detail-panel"><h3>2. บัญชีรับเงินจริง</h3>{!chosen.ack&&(!chosen.verified||editingAccount)?<><label>เลือกบัญชีตามหลักฐาน ไม่ใช่บัญชีที่ระบุใน Invoice</label><select value={drafts[chosen.p.id]||''} disabled={Boolean(busy)} onChange={e=>setDrafts(v=>({...v,[chosen.p.id]:e.target.value as ActualPaymentDestination|''}))}><option value="">เลือกบัญชี</option>{Object.entries(accounts).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select><div className="bf-detail-actions"><button type="button" className="bf-btn main" disabled={!drafts[chosen.p.id]||Boolean(busy)} onClick={()=>confirm(chosen.p)}>ยืนยันบัญชี</button>{chosen.verified&&<button type="button" className="bf-btn" onClick={()=>setEditingAccount(false)}>ยกเลิกการแก้ไข</button>}</div></>:<div className="bf-detail-actions"><span className="bf-status ok">ยืนยันแล้ว · {accounts[chosen.p.paymentConfirmation?.destination||'']||'—'}</span>{!chosen.ack&&<button type="button" className="bf-btn" onClick={()=>{setEditingAccount(true);setDrafts(v=>({...v,[chosen.p.id]:chosen.p.paymentConfirmation?.destination||''}))}}>แก้ไขบัญชี</button>}</div>}</section>
 {chosen.taxReview&&<div role="alert" style={{padding:12,border:'1px solid #e4c295',borderRadius:8,background:'#fff8ed',color:'#875613',fontSize:13}}>{chosen.taxReview} · ไม่แก้ยอดหรือ VAT อัตโนมัติ {chosen.ack?'· มีเอกสารเดิมแล้ว กรุณาประสานฝ่ายบัญชี':'· ระงับการออกใบเสร็จใหม่จนกว่าจะตรวจสอบ'}</div>}<section className="bf-detail-panel"><h3>3. ใบเสร็จรับเงิน</h3>{chosen.ack||chosen.canIssue?<button type="button" className={'bf-btn '+(chosen.ack?'doc':'main')} disabled={Boolean(busy)} onClick={()=>issue(chosen)}><FileText size={16}/>{chosen.ack?'เปิดใบเสร็จ PDF':'ออกใบเสร็จรับเงิน'}</button>:<span className="bf-sub">{chosen.taxReview?'ให้ฝ่ายบัญชีตรวจสอบก่อนออกใบเสร็จ':!chosen.verified?'ยืนยันบัญชีก่อนดำเนินการ':chosen.p.paymentConfirmation?.destination==='company_transfer'?'บัญชีบริษัท: ฝ่ายบัญชีเป็นผู้ออกใบเสร็จ':'รายการนี้ไม่เข้าเงื่อนไขออกใบเสร็จในระบบ'}</span>}</section>
 <div className="bf-detail-actions">{chosen.booking&&<button type="button" className="bf-btn" onClick={()=>onOpenBooking(chosen.p.id)}>เปิดข้อมูลลูกค้า / แก้ไขสลิป</button>}{chosen.invoice&&chosen.booking&&<button type="button" className="bf-btn" onClick={()=>setPreviewInvoiceId(chosen.invoice!.id)}>เปิด Invoice</button>}<button type="button" className="bf-btn" onClick={closeDetail}>ปิด</button></div></div></Modal>}
 {previewInvoice&&previewBooking&&<InvoicePreview value={{invoice:previewInvoice,tracking:previewBooking}} settings={settings} language={language} payments={payments.filter(p=>p.trackingId===previewBooking.id)} invoices={invoices.filter(i=>i.trackingId===previewBooking.id)} onClose={()=>setPreviewInvoiceId('')} onOpenInvoice={i=>setPreviewInvoiceId(i.id)} onSaveInvoice={onSaveInvoice} onSaveTracking={onSaveTracking}/>}
 {receipt&&<Modal open={true} title="ใบเสร็จรับเงิน / Receipt" wide onClose={()=>setReceipt(null)}><SavedReceiptPreview receipt={receipt} settings={settings} onClose={()=>setReceipt(null)}/></Modal>}</div>;
}

function ReviewHub({initialTab,trackings,invoices,payments,quotations,onOpen,onRefresh,onCreate,onAgentRate,collection}:{initialTab:string;trackings:CustomerTracking[];invoices:PaymentInvoice[];payments:PaymentTransaction[];quotations:QuotationRecord[];onOpen:(row:ReviewRow)=>void;onRefresh:()=>void;onCreate:()=>void;onAgentRate:()=>void;collection?:InvoiceCollectionActions}){
 const [q,setQ]=useState(''),[filter,setFilter]=useState(initialTab==='bookings'?'active':'all'),[page,setPage]=useState(1);
 const tab=initialTab;
 const byId=new Map(trackings.map(t=>[t.id,t]));
 const invById=new Map(invoices.map(t=>[t.id,t]));
 const bookingRef=(id:string)=>byId.get(id)?.sourceQuotationNo||'—';
 const groups:Record<string,ReviewRow[]>={
 quotations:quotations.map(t=>({id:t.id,ref:t.quotationNo,customer:t.customerName,detail:t.packageName,date:t.createdAt,status:t.status,amount:t.totalAmount,trackingId:t.convertedTrackingId,quotationId:t.id,searchExtra:t.phone})),
 bookings:trackings.map(t=>({id:t.id,ref:t.sourceQuotationNo||'—',customer:t.customerName,detail:t.packageName,date:t.travelStartDate,status:t.status,amount:t.grandTotalAmount??t.totalAmount,trackingId:t.id,searchExtra:[t.flightPnr,t.phone].join(' '),stage:stageLabel(getJourneyStage(t,invoices,payments),true),nextAction:nextRecommendedAction(t,true,invoices,payments),due:workflowDeadline(t,invoices,payments),owner:t.salesOwnerName,endDate:t.travelEndDate,journey:getJourneyStage(t,invoices,payments),closed:t.status!=='lost'&&(Boolean(t.closedAt)||t.status==='completed'||getJourneyStage(t,invoices,payments)==='closed'),cancelled:t.status==='lost'||getJourneyStage(t,invoices,payments)==='cancelled',active:!['closed','cancelled'].includes(getJourneyStage(t,invoices,payments))&&t.status!=='completed'&&!t.closedAt})),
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
 if(tab==='invoices')return <InvoiceCustomerGroups trackings={trackings} invoices={invoices} payments={payments} onOpen={onOpen} collection={collection}/>;
 return <div className="bo-list-page"><header className="bo-page-header"><div><h1 className="bo-page-title">{titles[tab]||'เอกสาร'}</h1>{tab==='bookings'&&<p style={{fontSize:13,color:'#82776b',margin:'6px 0 0'}}>แสดงงานที่ยังไม่ปิด เรียงตามวันเดินทางใกล้ที่สุด · งานค้างแสดงกำหนดติดตาม</p>}</div><div className="bo-page-header-actions">{tab==='quotations'&&<button className="bo-secondary-btn" onClick={onAgentRate}><FileText size={16}/>ใบราคา Agent</button>}{['quotations','bookings'].includes(tab)&&<button className="bo-primary-btn" onClick={onCreate}><Plus size={16}/>{tab==='quotations'?'สร้างใบเสนอราคา':'สร้างการจองใหม่'}</button>}</div></header>{tab==='bookings'&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:12,marginBottom:16}}>{[['active','กำลังติดตาม',rows.filter(t=>t.active).length],['won','ยืนยันการจองแล้ว',rows.filter(t=>t.active&&t.status==='won').length],['due','ถึงกำหนด / งานค้าง',rows.filter(isDue).length],['completed','ปิดจบงาน',rows.filter(t=>t.closed).length],['lost','ยกเลิก',rows.filter(t=>t.cancelled).length]].map(([key,label,count])=><button type="button" key={key} className="bo-section-card" style={{textAlign:'left',padding:'14px 18px',color: '#3b332a',borderColor:filter===key?'#b18d51':undefined}} onClick={()=>{setFilter(String(key));setPage(1)}}><span style={{display:'block',fontSize:12,color:'#82776b'}}>{label}</span><strong style={{display:'block',fontSize:24,marginTop:4}}>{count}</strong></button>)}</div>}<section className="bo-section-card"><div className="bo-list-card-toolbar"><label className="bo-search"><Search size={16}/><input aria-label="ค้นหา" value={q} placeholder={placeholders[tab]} onChange={e=>{setQ(e.target.value);setPage(1)}}/></label>{(filters[tab]||[]).length>0&&<div className="bo-filter-chips">{(tab==='bookings'?filters[tab]:['all',...filters[tab]]).map(v=><button type="button" className={filter===v?'active':''} key={v} onClick={()=>{setFilter(v);setPage(1)}}>{filterLabels[v]||v}</button>)}</div>}</div><div className="bo-table-wrap"><table className="bo-table"><thead><tr>{columns.map(c=><th key={c.title}>{c.title}</th>)}</tr></thead><tbody>{filtered.slice((activePage-1)*20,activePage*20).map(t=><tr key={t.id} className="clickable" tabIndex={0} onClick={()=>onOpen(t)} onKeyDown={e=>{if(e.key==='Enter')onOpen(t)}}>{columns.map(c=><td key={c.title}>{c.render(t)}</td>)}</tr>)}{!filtered.length&&<tr><td colSpan={columns.length} style={{padding:30,textAlign:'center'}}>ไม่พบรายการ</td></tr>}</tbody></table></div>{pages>1&&<div className="bo-pagination"><span>{filtered.length} รายการ</span><div><button disabled={activePage<=1} onClick={()=>setPage(activePage-1)}>ก่อนหน้า</button>{activePage} / {pages}<button disabled={activePage>=pages} onClick={()=>setPage(activePage+1)}>ถัดไป</button></div></div>}</section></div>
}
function DesignerDashboard({user,trackings,quotations,invoices,payments,onNavigate,onBooking}:{user:User;trackings:CustomerTracking[];quotations:QuotationRecord[];invoices:PaymentInvoice[];payments:PaymentTransaction[];onNavigate:(path:string)=>void;onBooking:(id:string)=>void}){
 const active=trackings.filter(x=>!['lost','completed'].includes(x.status)&&!x.closedAt&&!['closed','cancelled'].includes(getJourneyStage(x,invoices,payments)));
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),year=Number(today.slice(0,4));
 const annual=trackings.filter(x=>x.status!=='lost'&&x.travelStartDate?.startsWith(String(year)));
 const pax=annual.reduce((n,x)=>n+Number(x.passengerCount||0)+(x.travelerAdditions||[]).filter(a=>a.status!=='cancelled').reduce((p,a)=>p+Number(a.passengerCount||0),0),0);
 const upcoming=active.filter(x=>x.travelStartDate&&x.travelStartDate>=today).sort((a,b)=>a.travelStartDate.localeCompare(b.travelStartDate)).slice(0,5),tasks=active.map(x=>({item:x,due:workflowDeadline(x,invoices,payments),action:nextRecommendedAction(x,true,invoices,payments)})).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||(a.item.travelStartDate||'9999').localeCompare(b.item.travelStartDate||'9999')).slice(0,5);
 const shortcuts=[{label:'ใบเสนอราคา',path:'/admin/quotations',Icon:Calculator},{label:'ติดตามลูกค้า',path:'/admin/bookings',Icon:ClipboardList},{label:'การตลาด',path:'/admin/marketing',Icon:Megaphone},...(user.role==='admin'?[{label:'ข้อมูลหลัก',path:'/admin/settings',Icon:Settings2}]:[])];
 return <div className="bo-list-page"><style>{'.bo-dash-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:24px}.bo-dash-stat{background:white;border:1px solid #e4e8e5;border-radius:22px;padding:24px;box-shadow:0 8px 24px #40332308}.bo-dash-stat span{display:block;color:#7f8983;font-size:13px}.bo-dash-stat strong{display:block;font-size:28px;color:#234438;margin-top:6px}.bo-dash-grid{display:grid;grid-template-columns:2fr 1fr;gap:20px;align-items:start;margin-bottom:16px}.bo-dash-head{font-size:16px;font-weight:500;margin:0 0 14px;padding-bottom:14px;border-bottom:1px solid #e6dccd}.bo-dash-row{display:block;background:none;border:0;color:inherit;text-align:left;width:100%;font-size:13px;padding:5px 0;cursor:pointer}.bo-dash-shortcuts{display:flex;gap:8px;flex-wrap:wrap}.bo-dash-shortcuts button,.bo-dash-shortcuts a{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border:1px solid #e6dccd;border-radius:8px;background:#fffdf9;color:#3b332a;font-size:13px;text-decoration:none}.bo-dash-shortcuts svg{width:17px;height:17px}@media(max-width:1000px){.bo-dash-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.bo-dash-grid{grid-template-columns:1fr}}'}</style><header className="bo-page-header"><div><h1 className="bo-page-title">Dashboard</h1><div style={{color:'#82776b',fontSize:14,marginTop:4}}>{user.name} · {user.role}</div></div></header><div className="bo-dash-stats">{[['กำลังติดตาม',active.length],['ส่ง QT แล้ว',trackings.filter(x=>x.status==='quote_sent').length],['ปิดการขาย',trackings.filter(x=>x.status==='won').length],['ใบเสนอราคา',quotations.length]].map(([label,n])=><article className="bo-dash-stat" key={label}><span>{label}</span><strong>{n}</strong></article>)}</div><div className="bo-dash-grid"><section className="bo-section-card"><h2 className="bo-dash-head">ทริปใกล้เดินทาง</h2>{upcoming.length?upcoming.map(x=><button className="bo-dash-row" key={x.id} onClick={()=>onBooking(x.id)}><span className="bo-mono">{x.sourceQuotationNo||'—'}</span> {x.customerName} · {boDate(x.travelStartDate)}</button>):<p>ไม่มีทริปที่กำหนดวันเดินทาง</p>}</section><section className="bo-section-card"><h2 className="bo-dash-head">งานที่ต้องทำ</h2>{tasks.length?tasks.map(x=><button type="button" className="bo-dash-row" key={x.item.id} onClick={()=>onBooking(x.item.id)}><strong>{x.item.customerName}</strong><div>{x.action}</div>{x.due&&<small style={{color:x.due<today?'#a23e32':x.due===today?'#875613':'#82776b'}}>{x.due<today?'เกินกำหนด ':x.due===today?'ครบกำหนดวันนี้ · ':'กำหนด '}{boDate(x.due)}</small>}</button>):<p>ไม่มีงานค้าง</p>}</section></div><section className="bo-section-card"><h2 className="bo-dash-head">เมนูลัด</h2><div className="bo-dash-shortcuts">{shortcuts.map(({label,path,Icon})=><button key={path} onClick={()=>onNavigate(path)}><Icon/>{label}</button>)}<a href="/" target="_blank" rel="noreferrer"><Globe2/>เปิดเว็บไซต์</a></div></section><section className="bo-section-card" style={{marginTop:16}}><h2 className="bo-dash-head">ผู้เดินทางปี {year+543}</h2><strong style={{fontSize:24,color:'#234438'}}>{pax} ท่าน</strong></section></div>
}

const STAGING_MODE = import.meta.env.VITE_BC_LIVE !== 'true';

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
      if (!isSupabaseConfigured) throw new Error('ไม่พบการตั้งค่าฐานข้อมูล Supabase จริง ไม่อนุญาตข้อมูล Demo');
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


  async function run(action: () => Promise<void>, success = t('saved')) {
    try { await action(); notify(success); }
    catch (error: any) { notify(`${t('error')}: ${error?.message || 'Unknown error'}`, 'error'); throw error; }
  }

  const liveRefresh = async () => { await loadData(false); notify(t('refreshDone')); };
  const liveSaveSettings = async (value: GlobalSettings) => run(async () => { await database.saveSettings(value); setSettings(await database.getSettings()); });
  const liveUploadLogo = async (file: File): Promise<string> => {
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
  const liveResetLogo = async (): Promise<void> => {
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

  const liveSaveHotel = async (value: Hotel) => run(async () => { await database.saveHotel(value); setHotels(await database.getHotels()); });
  const liveDeleteHotel = async (id: string) => run(async () => { await database.deleteHotel(id); setHotels(await database.getHotels()); }, t('deleted'));
  const liveSavePackage = async (value: TourPackage) => run(async () => { await database.savePackage(value); setPackages(await database.getPackages()); });
  const liveDeletePackage = async (id: string) => run(async () => { await database.deletePackage(id); setPackages(await database.getPackages()); }, t('deleted'));
  const liveCreateUser = async (value: CreateSystemUserInput): Promise<User> => {
    let created!: User;
    await run(async () => { created = await database.createUser(value); setUsers(await database.getUsers()); }, 'เพิ่มผู้ใช้งานเรียบร้อยแล้ว');
    return created;
  };
  const liveSaveUser = async (value: User) => run(async () => { await database.saveUser(value); setUsers(await database.getUsers()); });
  const liveDeleteUser = async (id: string) => run(async () => { await database.deleteUser(id); setUsers(await database.getUsers()); }, t('deleted'));
  const liveSaveTracking = async (value: CustomerTracking) => run(async () => { await database.saveTracking(value); setTrackings(await database.getTrackings()); });
  const liveSaveQuotation = async (value: QuotationRecord) => run(async () => { await database.saveQuotation(value); setQuotations(await database.getQuotations()); }, 'บันทึกใบเสนอราคาเรียบร้อยแล้ว');
  const liveDeleteQuotation = async (id: string) => run(async () => { await database.deleteQuotation(id); setQuotations(await database.getQuotations()); }, t('deleted'));
  const liveSaveTourProgram = async (value: TourProgram) => run(async () => { await database.saveTourProgram(value); setTourPrograms(await database.getTourPrograms()); }, 'บันทึกโปรแกรมทัวร์เรียบร้อยแล้ว');
  const liveSaveTourAttraction = async (value: TourAttraction) => run(async () => { await database.saveTourAttraction(value); setTourAttractions(await database.getTourAttractions()); }, 'บันทึกสถานที่เรียบร้อยแล้ว');
  const liveDeleteTourAttraction = async (id: string) => run(async () => { await database.deleteTourAttraction(id); setTourAttractions(await database.getTourAttractions()); }, t('deleted'));
  const liveSaveTourFestival = async (value: TourFestival) => run(async () => { await database.saveTourFestival(value); setTourFestivals(await database.getTourFestivals()); }, 'บันทึกเทศกาลเรียบร้อยแล้ว');
  const liveDeleteTourFestival = async (id: string) => run(async () => { await database.deleteTourFestival(id); setTourFestivals(await database.getTourFestivals()); }, t('deleted'));
  const liveDeleteTourProgram = async (id: string) => run(async () => { await database.deleteTourProgram(id); setTourPrograms(await database.getTourPrograms()); }, t('deleted'));
  const liveDeleteTracking = async (id: string) => run(async () => { await database.deleteTracking(id); setTrackings(await database.getTrackings()); setInvoices(await database.getInvoices()); setPayments(await database.getPaymentTransactions()); }, t('deleted'));
  const liveSaveInvoice = async (value: PaymentInvoice) => run(async () => { await database.saveInvoice(value); setInvoices(await database.getInvoices()); });
  const liveDeleteInvoice = async (id: string) => run(async () => { await database.deleteInvoice(id); setInvoices(await database.getInvoices()); }, t('deleted'));
  const liveSavePayment = async (value: PaymentTransaction) => run(async () => { await database.savePaymentTransaction(value); setPayments(await database.getPaymentTransactions()); });
  const liveDeletePayment = async (id: string) => run(async () => { await database.deletePaymentTransaction(id); setPayments(await database.getPaymentTransactions()); }, t('deleted'));
  const liveUploadPaymentSlip = async (trackingId: string, paymentId: string, file: File) => {
    try { return await database.uploadPaymentSlip(trackingId, paymentId, file); }
    catch (error: any) { notify(`${t('error')}: ${error?.message || 'อัปโหลดสลิปไม่สำเร็จ'}`, 'error'); throw error; }
  };
  const liveGetPaymentSlipUrl = async (path: string) => {
    try { return await database.getPaymentSlipUrl(path); }
    catch (error: any) { notify(`${t('error')}: ${error?.message || 'เปิดสลิปไม่สำเร็จ'}`, 'error'); throw error; }
  };
  const liveDeletePaymentSlip = async (path: string) => {
    try { await database.deletePaymentSlip(path); }
    catch (error: any) { notify(`${t('error')}: ${error?.message || 'ลบสลิปไม่สำเร็จ'}`, 'error'); throw error; }
  };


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
  const refresh = async () => {if(!STAGING_MODE){return liveRefresh();}
    if(refreshLock.current)return;
    if(!window.confirm('โหลดข้อมูลจริงใหม่ และทิ้งฟอร์ม / Draft / รายการทดลองที่ยังไม่ได้เก็บทั้งหมด?'))return;
    refreshLock.current=true;setRefreshing(true);
    try{
      if(!await loadData(false)){setLoadError('');return;}
      clearStagingTrackingDrafts();testSlips.clear();setSavedDocument(null);setReviewTarget(null);setSimulationDirty(false);delete document.documentElement.dataset.stagingDirty;setDataRevision(v=>v+1);notify('โหลดข้อมูลจริงใหม่แล้ว');
    }finally{refreshLock.current=false;setRefreshing(false);}
  };
  const saveSettings=async(value:GlobalSettings)=>{if(!STAGING_MODE){return liveSaveSettings(value);}setSettings(value);changed();};
  const uploadLogo=async(file:File):Promise<string>=>{if(!STAGING_MODE){return liveUploadLogo(file);}
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>2*1024*1024)throw Error('รองรับ PNG/JPG/WEBP ไม่เกิน 2 MB');
    const url=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('อ่านไฟล์ไม่สำเร็จ'));reader.readAsDataURL(file);});
    setSettings(prev=>prev?{...prev,logoUrl:url}:prev);changed('ทดลองอัปโหลดโลโก้');return url;
  };
  const resetLogo=async()=>{if(!STAGING_MODE){return liveResetLogo();}setSettings(prev=>prev?{...prev,logoUrl:''}:prev);changed();};
  const saveHotel=async(value:Hotel)=>{if(!STAGING_MODE){return liveSaveHotel(value);}return upsert(setHotels,value);};
  const deleteHotel=async(id:string)=>{if(!STAGING_MODE){return liveDeleteHotel(id);}return remove(setHotels,id);};
  const savePackage=async(value:TourPackage)=>{if(!STAGING_MODE){return liveSavePackage(value);}return upsert(setPackages,value);};
  const deletePackage=async(id:string)=>{if(!STAGING_MODE){return liveDeletePackage(id);}return remove(setPackages,id);};
  const createUser=async(value:CreateSystemUserInput):Promise<User>=>{if(!STAGING_MODE){return liveCreateUser(value);}
    if(users.some(u=>u.email.toLowerCase()===value.email.toLowerCase()))throw Error('อีเมลซ้ำ');
    const created:User={id:'test-'+crypto.randomUUID(),name:value.name,email:value.email,role:value.role,createdAt:new Date().toISOString()};
    upsert(setUsers,created);return created;
  };
  const saveUser=async(value:User)=>{if(!STAGING_MODE){return liveSaveUser(value);}return upsert(setUsers,value);};
  const deleteUser=async(id:string)=>{if(!STAGING_MODE){return liveDeleteUser(id);}return remove(setUsers,id);};
  const saveTracking=async(value:CustomerTracking)=>{if(!STAGING_MODE){return liveSaveTracking(value);}return upsert(setTrackings,value);};
  const deleteTracking=async(id:string)=>{if(!STAGING_MODE){return liveDeleteTracking(id);}remove(setTrackings,id);setInvoices(rows=>rows.filter(i=>i.trackingId!==id));setPayments(rows=>rows.filter(p=>p.trackingId!==id));};
  const saveQuotation=async(value:QuotationRecord)=>{if(!STAGING_MODE){return liveSaveQuotation(value);}return upsert(setQuotations,value);};
  const deleteQuotation=async(id:string)=>{if(!STAGING_MODE){return liveDeleteQuotation(id);}return remove(setQuotations,id);};
  const saveTourProgram=async(value:TourProgram)=>{if(!STAGING_MODE){return liveSaveTourProgram(value);}return upsert(setTourPrograms,value);};
  const deleteTourProgram=async(id:string)=>{if(!STAGING_MODE){return liveDeleteTourProgram(id);}return remove(setTourPrograms,id);};
  const saveTourAttraction=async(value:TourAttraction)=>{if(!STAGING_MODE){return liveSaveTourAttraction(value);}return upsert(setTourAttractions,value);};
  const deleteTourAttraction=async(id:string)=>{if(!STAGING_MODE){return liveDeleteTourAttraction(id);}return remove(setTourAttractions,id);};
  const saveTourFestival=async(value:TourFestival)=>{if(!STAGING_MODE){return liveSaveTourFestival(value);}return upsert(setTourFestivals,value);};
  const deleteTourFestival=async(id:string)=>{if(!STAGING_MODE){return liveDeleteTourFestival(id);}return remove(setTourFestivals,id);};
  const saveInvoice=async(value:PaymentInvoice)=>{if(!STAGING_MODE){return liveSaveInvoice(value);}return upsert(setInvoices,value);};
  const deleteInvoice=async(id:string)=>{if(!STAGING_MODE){return liveDeleteInvoice(id);}return remove(setInvoices,id);};
  const savePayment=async(value:PaymentTransaction)=>{if(!STAGING_MODE){return liveSavePayment(value);}return upsert(setPayments,value);};
  const deletePayment=async(id:string)=>{if(!STAGING_MODE){return liveDeletePayment(id);}return remove(setPayments,id);};
  const uploadPaymentSlip=async(trackingId:string,paymentId:string,file:File)=>{if(!STAGING_MODE){return liveUploadPaymentSlip(trackingId,paymentId,file);}
    const path='staging-local/'+trackingId+'/'+paymentId+'/'+crypto.randomUUID();testSlips.set(path,file);changed('ทดลองแนบสลิป');return {path,fileName:file.name,mimeType:file.type,size:file.size};
  };
  const getPaymentSlipUrl=async(path:string)=>{if(!STAGING_MODE){return liveGetPaymentSlipUrl(path);}
    if(path.startsWith('staging-local/')){const file=testSlips.get(path);if(!file)throw Error('ไม่พบไฟล์ในชุดทดลอง');return URL.createObjectURL(file);}
    return database.getPaymentSlipUrl(path);
  };
  const deletePaymentSlip=async(path:string)=>{if(!STAGING_MODE){return liveDeletePaymentSlip(path);}testSlips.delete(path);changed('ลบสลิปในชุดทดลองเท่านั้น');};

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

  if (STAGING_MODE && typeof window !== 'undefined' && window.location.hostname === 'bhutan-center-pricing-update.vercel.app') return <div style={{padding:32}}>การตั้งค่า Production ไม่ถูกต้อง ระบบระงับการใช้งานเพื่อป้องกันการบันทึกข้อมูลผิดพลาด</div>;
  if (!isSupabaseConfigured) return <div style={{padding:32}}>ไม่พบการตั้งค่าฐานข้อมูลจริง จึงไม่เปิดข้อมูล Demo</div>;
  if (loadError) return <div style={{padding:32}}><h2>โหลดข้อมูลไม่สำเร็จ</h2><p>{loadError}</p><button onClick={()=>void loadData()}>ลองอีกครั้ง</button><button onClick={()=>{setLoadError('');void logout()}}>ออกจากระบบ</button></div>;
  if (loading || (currentUser && !settings)) {
    return <div className="app-loading"><RefreshCw/><strong>{t('loading')}</strong><span>Bhutan Center Pricing</span></div>;
  }

  return <>
    {!currentUser && <Login users={users} onSuccess={loginSuccess}/>} 
    {currentUser && settings && <UnifiedBackOfficeShell key={dataRevision} currentUser={currentUser} settings={settings} workspace={workspace} currentPath={currentPath} onNavigate={(next, path) => {setReviewTarget(null);setReviewMode(false);navigateWorkspace(next,path)}} onLogout={logout}>
      {STAGING_MODE &&       <div style={{padding:'4px 20px',fontSize:11,background:'#f5ead2',color:'#654c15',fontWeight:700,display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}>STAGING · ข้อมูลจริง / ทดลองชั่วคราว {simulationDirty && ' · มีข้อมูลทดลอง'} <button type="button" disabled={refreshing} onClick={()=>void refresh()}>{refreshing?'กำลังโหลดข้อมูล':'คืนค่าข้อมูลจริง'}</button></div>}
      {workspace === 'dashboard' && moduleTab==='payments' && <PaymentReviewCenter trackings={trackings} invoices={invoices} payments={payments} settings={settings} currentUser={currentUser} onSavePayment={savePayment} onSaveInvoice={saveInvoice} onSaveTracking={saveTracking} onGetSlip={getPaymentSlipUrl} onOpenBooking={id=>navigateWorkspace('tracking','/admin/payments/'+encodeURIComponent(id))}/>}
      {workspace === 'dashboard' && moduleTab!=='payments' && (reviewMode || moduleTab) && <ReviewHub collection={{settings,currentUser,onSavePayment:savePayment,onSaveInvoice:saveInvoice,onSaveTracking:saveTracking,onUploadPaymentSlip:uploadPaymentSlip}} key={moduleTab || 'all'} initialTab={moduleTab || 'bookings'} trackings={trackings} invoices={invoices} payments={payments} quotations={quotations} onRefresh={()=>void refresh()} onCreate={()=>navigateWorkspace(moduleTab==='quotations'?'front':'tracking',moduleTab==='quotations'?'/admin/quotations/new':'/admin/bookings/new')} onAgentRate={()=>navigateWorkspace('front','/admin/quotations/agent-rate')} onOpen={row=>{if(row.quotationId||row.receiptPaymentId){setSavedDocument(row);return;}if(row.invoiceId){navigateWorkspace('tracking','/admin/invoices/'+encodeURIComponent(row.invoiceId));return;}if(moduleTab==='payments'){navigateWorkspace('tracking','/admin/payments/'+encodeURIComponent(row.id));return;}if(row.trackingId)navigateWorkspace('tracking','/admin/bookings/'+encodeURIComponent(row.trackingId));}}/>}
      {workspace === 'dashboard' && !reviewMode && !moduleTab && <DesignerDashboard user={currentUser} trackings={trackings} quotations={quotations} invoices={invoices} payments={payments} onNavigate={path=>navigateWorkspace(workspaceFromPath(path),path)} onBooking={id=>navigateWorkspace('tracking','/admin/bookings/'+encodeURIComponent(id))}/>} 
      {workspace === 'front' && <FrontOffice key={currentPath} embedded initialAgentRate={currentPath.endsWith('/agent-rate')} onReturnToQuotations={()=>navigateWorkspace('dashboard','/admin/quotations')} settings={settings} packages={packages} currentUser={currentUser} onSaveQuotation={saveQuotation} onOpenDashboard={() => navigateWorkspace('dashboard')} onOpenTracking={() => navigateWorkspace('tracking')} onOpenAdmin={() => navigateWorkspace('admin')} onLogout={logout}/>} 
      {workspace === 'tourProgram' && <TourProgramBuilder currentUser={currentUser} trackings={trackings} programs={tourPrograms} attractions={tourAttractions} festivals={tourFestivals} onSave={saveTourProgram} onDelete={deleteTourProgram} onSaveAttraction={saveTourAttraction} onDeleteAttraction={deleteTourAttraction} onSaveFestival={saveTourFestival} onDeleteFestival={deleteTourFestival}/>} 
      {workspace === 'tracking' && detailRoute && detailId!=='new' && (detailRoute[1]==='bookings'?!trackings.some(t=>t.id===detailId):detailRoute[1]==='payments'?!paymentRoute||!trackings.some(t=>t.id===paymentRoute.trackingId):!invoices.some(i=>i.id===detailId&&trackings.some(t=>t.id===i.trackingId))) ? <section className="bo-list-page"><h1>ไม่พบรายการที่ต้องการ</h1><p>รายการอาจถูกลบหรือไม่สามารถเข้าถึงได้</p><button type="button" className="bo-primary-btn" onClick={()=>navigateWorkspace('dashboard','/admin/'+detailRoute[1])}>กลับหน้ารายการ</button></section> : workspace === 'tracking' && <CustomerTrackingWorkspace key={currentPath} initialNewBooking={currentPath==='/admin/bookings/new'} initialTrackingId={trackingRouteId} initialInvoiceId={invoiceRouteId} initialPaymentTab={Boolean(paymentRoute)} initialPaymentId={paymentRoute?.id} onBookingBack={()=>navigateWorkspace('dashboard',detailRoute?.[1]==='payments'?'/admin/payments':'/admin/bookings')} onInvoiceBack={invoiceRouteId?()=>navigateWorkspace('dashboard','/admin/invoices'):undefined} settings={settings} packages={packages} users={users} currentUser={currentUser} trackings={trackings} invoices={invoices} payments={payments} quotations={quotations} onSaveQuotation={saveQuotation} onDeleteQuotation={deleteQuotation} onBack={() => navigateWorkspace('dashboard')} onOpenAdmin={() => navigateWorkspace('admin')} onLogout={logout} onSaveTracking={saveTracking} onDeleteTracking={deleteTracking} onSaveInvoice={saveInvoice} onDeleteInvoice={deleteInvoice} onSavePayment={savePayment} onDeletePayment={deletePayment} onUploadPaymentSlip={uploadPaymentSlip} onGetPaymentSlipUrl={getPaymentSlipUrl} onDeletePaymentSlip={deletePaymentSlip}/>} 
      {workspace === 'admin' && currentUser.role === 'admin' && <Admin
        key={currentPath} embedded settings={settings} hotels={hotels} packages={packages} users={users} trackings={trackings} invoices={invoices} payments={payments} currentUser={currentUser} mode={database.mode}
        onBack={() => navigateWorkspace('dashboard')} onOpenTracking={() => navigateWorkspace('tracking')} onLogout={logout} onRefresh={refresh}
        onSaveSettings={saveSettings} onUploadLogo={uploadLogo} onResetLogo={resetLogo} onSaveHotel={saveHotel} onDeleteHotel={deleteHotel}
        onSavePackage={savePackage} onDeletePackage={deletePackage} onCreateUser={createUser} onSaveUser={saveUser} onDeleteUser={deleteUser}
      />}
      {workspace === 'growth' && <GrowthWorkspace currentPath={currentPath} onNavigateTab={path=>navigateWorkspace('growth',path)} staging={STAGING_MODE} currentUser={currentUser} packages={packages} trackings={trackings} quotations={quotations} onBack={() => navigateWorkspace('dashboard')} onLogout={logout}/>}
      
    </UnifiedBackOfficeShell>}
    {currentUser && settings && archivedQuote && <QuotationPreview open={true} onClose={()=>setSavedDocument(null)} result={archivedQuote.pricingResult} customer={{name:archivedQuote.customerName,phone:archivedQuote.phone,email:archivedQuote.email,invoiceAddress:archivedQuote.invoiceAddress,note:archivedQuote.note}} currentUser={{...currentUser,name:archivedQuote.createdByName || currentUser.name}} quotationNo={archivedQuote.quotationNo} issuedAt={archivedQuote.createdAt} onStartBooking={()=>void startBookingFromQuote(archivedQuote)} bookingActionLabel={archivedQuote.convertedTrackingId||trackings.some(t=>t.sourceQuotationId===archivedQuote.id)?'เปิดการจอง':'ยืนยันราคา → สร้างการจอง'} bookingActionDisabled={archivedQuote.status==='lost'}/>}
    {currentUser && settings && archivedReceipt && <Modal open={true} title="ใบเสร็จรับเงิน / Receipt" onClose={()=>setSavedDocument(null)} wide><SavedReceiptPreview receipt={archivedReceipt} settings={settings} onClose={()=>setSavedDocument(null)}/></Modal>}
    <ToastStack items={toasts} onDismiss={(id) => setToasts((list) => list.filter((item) => item.id !== id))}/>
  </>;
}
