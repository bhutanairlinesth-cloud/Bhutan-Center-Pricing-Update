import React, { useMemo, useState } from 'react';
import {
  ArrowRight, Banknote, CalendarDays, CheckCircle2, CircleDollarSign, Clock3,
  Coins, FileClock, Landmark, Plane, ReceiptText, TrendingUp, WalletCards,
} from 'lucide-react';
import { CustomerTracking, PaymentInvoice, PaymentTransaction, TravelerAddition } from '../types';
import { formatDate, formatNumber, formatTHB } from '../utils/format';
import { useI18n } from '../i18n';
import { customerGrandTotal, totalAirfareAndTaxCost, supplementalNonTicketCostTotal, customerVatAddOnTotal } from './CustomerTracking';

interface Props {
  trackings: CustomerTracking[];
  invoices: PaymentInvoice[];
  payments: PaymentTransaction[];
  onOpenTracking: () => void;
}

interface JobMetrics {
  tracking: CustomerTracking;
  sales: number;
  vat: number;
  gross: number;
  airfare: number;
  fareCost: number;
  taxCost: number;
  land: number;
  otherCosts: number;
  totalCosts: number;
  profit: number;
  received: number;
  outstanding: number;
  saleDate: string;
  closedDate: string;
  closed: boolean;
}

const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function positive(value: unknown) {
  return Math.max(0, Number(value || 0));
}

function activeAdditions(item: CustomerTracking) {
  return (item.travelerAdditions || []).filter((entry) => entry.status !== 'cancelled');
}

function additionPackageSales(entry: TravelerAddition, fallbackPrice: number) {
  const pax = positive(entry.passengerCount);
  const packagePrice = positive(entry.packagePricePerPerson || fallbackPrice);
  const business = positive(entry.businessUpgradeCount) * positive(entry.businessUpgradePerPerson);
  const single = positive(entry.singleRoomCount) * positive(entry.singleSupplementPerPerson);
  const extras = (entry.extraLines || []).reduce((sum, line) => sum + positive(line.totalTHB || positive(line.quantity) * positive(line.unitPriceTHB)), 0);
  return pax * packagePrice + business + single + extras;
}

function additionAirfare(entry: TravelerAddition) {
  return positive(entry.passengerCount) * (positive(entry.ticketPricePerPerson) + positive(entry.airportTaxPerPerson));
}

function additionOtherCost(entry: TravelerAddition) {
  const single = positive(entry.singleRoomCount) * positive(entry.singleSupplementCostPerPerson);
  const extras = (entry.extraLines || []).reduce((sum, line) => sum + positive(line.totalCostTHB || positive(line.quantity) * positive(line.costPerUnitTHB)), 0);
  return single + extras;
}

function activeInvoicesFor(trackingId: string, invoices: PaymentInvoice[]) {
  return invoices.filter((invoice) => invoice.trackingId === trackingId && invoice.status !== 'cancelled');
}

function travelerInvoiceIds(item: CustomerTracking) {
  return new Set(activeAdditions(item).map((entry) => entry.invoiceId).filter(Boolean));
}

function generalSupplementalInvoices(item: CustomerTracking, invoices: PaymentInvoice[]) {
  const travelerIds = travelerInvoiceIds(item);
  return activeInvoicesFor(item.id, invoices).filter((invoice) => invoice.installment === 'supplemental' && !travelerIds.has(invoice.id));
}

function totalReceived(trackingId: string, payments: PaymentTransaction[]) {
  return payments.filter((payment) => payment.trackingId === trackingId).reduce((sum, payment) => {
    if (payment.type === 'refund') return sum - Math.abs(positive(payment.amount));
    return sum + positive(payment.amount);
  }, 0);
}

function metricFor(item: CustomerTracking, invoices: PaymentInvoice[], payments: PaymentTransaction[]): JobMetrics {
  // The canonical Booking calculation excludes the Agent service-fee VAT split from new revenue.
  const general=generalSupplementalInvoices(item,invoices).filter(x=>x.documentData?.agentVatMode!=='service_split_invoice');
  const extraVat=general.reduce((sum,x)=>sum+positive(x.vatAmount),0);
  // General supplemental invoice amounts already include VAT; remove it once from net sales.
  const sales=Math.max(0,customerGrandTotal(item,invoices)-extraVat);
  const vat=customerVatAddOnTotal(item,invoices)+extraVat;
  const gross=sales+vat;
  const fareCost=positive(item.ticketAmount)+activeAdditions(item).reduce((sum,a)=>sum+positive(a.ticketPricePerPerson)*positive(a.passengerCount),0);
  const taxCost=positive(item.airportTaxAmount)+activeAdditions(item).reduce((sum,a)=>sum+positive(a.airportTaxPerPerson)*positive(a.passengerCount),0);
  const airfare=totalAirfareAndTaxCost(item);
  const land=positive(item.landPayment);
  const otherCosts=supplementalNonTicketCostTotal(item,invoices);
  const totalCosts=airfare+land+otherCosts;
  const profit=gross-vat-totalCosts;
  const received=totalReceived(item.id,payments);
  const closed = Boolean(item.closedAt) || item.status === 'completed';

  return {
    tracking: item,
    sales,vat,gross,
    airfare,fareCost,taxCost,
    land,
    otherCosts,
    totalCosts,
    profit,
    received,
    outstanding: Math.max(0, gross - received),
    saleDate: item.bookingConfirmedAt || item.quotationSentAt || item.createdAt || item.travelStartDate,
    closedDate: item.closedAt || item.updatedAt || item.travelEndDate,
    closed,
  };
}


function splitReceipt(amount:number, type:PaymentTransaction['type'], invoice?:PaymentInvoice) {
  // Amounts are allocated proportionally to the issued document, never inferred from bank instructions.
  const cents=(v:number)=>Math.round(v*100);
  const signed=cents(amount);
  const result={ticket:0,packageNet:0,vat:0,other:signed,estimated:false};
  const ticket=invoice?.documentData?.kind==='ticket_added'||invoice?.installment==='deposit'||type==='ticket_deposit';
  if(ticket){result.ticket=signed;result.other=0;return result;}
  if(!invoice||invoice.status==='cancelled')return result;
  if(!['package_balance','full_payment','supplemental','refund'].includes(type))return result;
  const full=invoice.installment==='full';
  const gross=cents(Number(invoice.amount));
  const vat=cents(Number(invoice.vatAmount||0));
  const batch=invoice.documentData?.ticketBatch;
  const fare=batch?.fareTotalTHB,tax=batch?.airportTaxTotalTHB;
  const ticketBase=full&&typeof fare==='number'&&typeof tax==='number'&&Number.isFinite(fare)&&Number.isFinite(tax)&&fare>=0&&tax>=0?cents(fare+tax):full?null:0;
  if(type==='full_payment'&&!full)return result;
  if(ticketBase===null||!Number.isFinite(gross)||!Number.isFinite(vat)||gross<=0||vat<0||ticketBase<0||ticketBase+vat>gross)return result;
  // Refunds only allocated when linked to a non-cancelled document; overpayments remain unallocated.
  const allocated=Math.sign(signed)*Math.min(Math.abs(signed),gross);
  result.ticket=Math.round(allocated*ticketBase/gross);
  result.vat=Math.round(allocated*vat/gross);
  result.packageNet=allocated-result.ticket-result.vat;
  result.other=signed-allocated;
  result.estimated=(full||vat>0)&&Math.abs(allocated)!==gross;
  return result;
}

type ProfitReceipt = {destination:string;split:ReturnType<typeof splitReceipt>;amount:number;p:PaymentTransaction;invoice?:PaymentInvoice};
function allocateClosedProfit(job:JobMetrics, rows:ProfitReceipt[]) {
  const cents=(v:number)=>Math.round(v*100);
  const total=cents(job.profit);
  const zero={company:0,owner:0,unallocated:total/100};
  if(!Number.isFinite(total)||job.sales<=0)return zero;
  // This is an allocation for management reporting, not a legal ownership or cash-profit determination.
  // Require matching net receipts to recognized revenue before attributing margin.
  if(rows.some(r=>r.p.type==='refund'&&(!r.invoice||r.split.other!==0)))return zero;
  const sum=(k:'ticket'|'packageNet')=>rows.reduce((n,r)=>n+r.split[k],0);
  const ticket=sum('ticket'),pack=sum('packageNet');
  const sales=cents(job.sales),air=cents(job.airfare),landOther=cents(job.land+job.otherCosts);
  if(ticket<0||pack<0||Math.abs(ticket+pack-sales)>1||rows.some(r=>r.split.other!==0))return zero;
  const ticketProfit=ticket-air,packageProfit=pack-landOther;
  const share=(dest:string)=>{
    const a=rows.filter(r=>r.destination===dest);
    const t=a.reduce((n,r)=>n+r.split.ticket,0),p=a.reduce((n,r)=>n+r.split.packageNet,0);
    // Negative bucket receipts or a cost with no matching revenue require manual allocation.
    if(t<0||p<0||t>ticket||p>pack)return 0;
    return Math.round((ticket>0?ticketProfit*t/ticket:0)+(pack>0?packageProfit*p/pack:0));
  };
  const company=share('company_transfer'),owner=share('owner_transfer');
  return {company:company/100,owner:owner/100,unallocated:(total-company-owner)/100};
}

function yearOf(value: string) {
  if (!value) return 0;
  const year = Number(value.slice(0, 4));
  return Number.isFinite(year) ? year : 0;
}

function monthOf(value: string) {
  if (!value) return -1;
  const month = Number(value.slice(5, 7)) - 1;
  return month >= 0 && month <= 11 ? month : -1;
}

function journeyLabel(item: CustomerTracking, th: boolean) {
  if (item.closedAt || item.status === 'completed') return th ? 'ปิดจบงาน' : 'Closed';
  if (item.landPaidAt) return th ? 'ชำระ LAND แล้ว' : 'LAND paid';
  if (item.fullPaymentReceivedAt) return th ? 'ชำระครบแล้ว' : 'Fully paid';
  if (item.visaReceivedAt) return th ? 'ได้รับวีซ่าแล้ว' : 'Visa received';
  if (item.documentsSentToLandAt) return th ? 'ส่งเอกสารให้ LAND แล้ว' : 'Sent to LAND';
  if (item.firstPaymentReceivedAt) return th ? 'รับชำระค่าตั๋วแล้ว' : 'Ticket payment received';
  if (item.invoice1SentAt) return th ? 'ออก Invoice 1 แล้ว' : 'Invoice 1 issued';
  if (item.bookingConfirmedAt) return th ? 'ยืนยันการจอง' : 'Booking confirmed';
  if (item.quotationSentAt) return th ? 'ส่งใบเสนอราคา' : 'Quotation sent';
  return th ? 'กำลังติดตาม' : 'Following up';
}

export function SalesDashboard({ trackings, invoices, payments, onOpenTracking }: Props) {
  const { language } = useI18n();
  const th = language === 'th';
  const metrics = useMemo(
    () => trackings.filter((item) => item.status !== 'lost').map((item) => metricFor(item, invoices, payments)),
    [trackings, invoices, payments],
  );
  const nowYear = new Date().getFullYear();
  const years = useMemo(() => {
    const set = new Set<number>([nowYear]);
    metrics.forEach((item) => {
      const sale = yearOf(item.saleDate);
      const closed = yearOf(item.closedDate);
      if (sale) set.add(sale);
      if (closed) set.add(closed);
    });
    payments.forEach(p=>{const y=yearOf(p.paidAt);if(y)set.add(y)});
    invoices.forEach(i=>{const y=yearOf(i.issueDate);if(y)set.add(y)});
    return Array.from(set).sort((a, b) => b - a);
  }, [metrics, nowYear,payments,invoices]);
  const [year, setYear] = useState(years[0] || nowYear);

  const soldThisYear = metrics.filter((item) => yearOf(item.saleDate) === year);
  const openThisYear = soldThisYear.filter((item) => !item.closed);
  const closedThisYear = metrics.filter((item) => item.closed && yearOf(item.closedDate) === year);

  const allSales = soldThisYear.reduce((sum, item) => sum + item.sales, 0);
  const openSales = openThisYear.reduce((sum, item) => sum + item.sales, 0);
  const closedSales = closedThisYear.reduce((sum, item) => sum + item.sales, 0);
  const closedAirfare = closedThisYear.reduce((sum, item) => sum + item.airfare, 0);
  const closedLand = closedThisYear.reduce((sum, item) => sum + item.land, 0);
  const closedOther = closedThisYear.reduce((sum, item) => sum + item.otherCosts, 0);
  const closedExpenses = closedAirfare + closedLand + closedOther;
  const closedProfit = closedThisYear.reduce((sum, item) => sum + item.profit, 0);
  const closedVat=closedThisYear.reduce((sum,item)=>sum+item.vat,0);
  const closedGross=closedSales+closedVat;
  const allAirfare = soldThisYear.reduce((sum, item) => sum + item.airfare, 0);
  const allFareCost=soldThisYear.reduce((sum,item)=>sum+item.fareCost,0);
  const allTaxCost=soldThisYear.reduce((sum,item)=>sum+item.taxCost,0);
  const allLand = soldThisYear.reduce((sum, item) => sum + item.land, 0);
  const allOther = soldThisYear.reduce((sum, item) => sum + item.otherCosts, 0);
  const allExpenses = allAirfare + allLand + allOther;
  const openReceived = openThisYear.reduce((sum, item) => sum + item.received, 0);
  const openOutstanding = openThisYear.reduce((sum, item) => sum + item.outstanding, 0);

  // Cash accounts are determined only from verified payment destinations, not the invoice bank setting.
  const invoiceById=new Map(invoices.map(i=>[i.id,i]));
  const bookingById=new Map(trackings.map(t=>[t.id,t]));
  const allCashRows=payments.map(p=>{
    const booking=bookingById.get(p.trackingId);
    const kind=p.type==='ticket_deposit'?'deposit':p.type==='package_balance'?'balance':p.type==='full_payment'?'full':null;
    const candidates=kind?invoices.filter(i=>i.trackingId===p.trackingId&&i.installment===kind&&i.status!=='cancelled'):[];
    const linked=p.invoiceId?invoiceById.get(p.invoiceId):undefined;
    const invoice=p.invoiceId?(linked?.trackingId===p.trackingId?linked:undefined):candidates.length===1?candidates[0]:undefined;
    const amount=p.type==='refund'?-Math.abs(positive(p.amount)):positive(p.amount);
    const confirmed=p.paymentConfirmation;
    const destination=confirmed?.confirmedAt&&['company_transfer','owner_transfer','card_or_other'].includes(confirmed.destination)?confirmed.destination:'unverified';
    const split=splitReceipt(amount,p.type,invoice);
    // Unlinked package payments remain in the review bucket: VAT cannot be allocated reliably.
    return {p,invoice,booking,amount,destination,split};
  });
  const cashRows=allCashRows.filter(r=>yearOf(r.p.paidAt)===year);
  const closedProfitRows=closedThisYear.map(job=>({job,...allocateClosedProfit(job,allCashRows.filter(r=>r.p.trackingId===job.tracking.id))}));
  const profitCompany=closedProfitRows.reduce((n,r)=>n+r.company,0);
  const profitOwner=closedProfitRows.reduce((n,r)=>n+r.owner,0);
  const profitUnallocated=closedProfitRows.reduce((n,r)=>n+r.unallocated,0);
  const [showProfitDetails,setShowProfitDetails]=useState(false);
  const accountGroups=[
    {id:'company_transfer',label:th?'บัญชีบริษัท':'Company account'},
    {id:'owner_transfer',label:th?'บัญชีเจ้านาย':'Owner account'},
    {id:'card_or_other',label:th?'บัตร / ช่องทางอื่น':'Card / other'},
    {id:'unverified',label:th?'ยังไม่ยืนยันบัญชี':'Unverified destination'}
  ].map(a=>{
    const rows=cashRows.filter(r=>r.destination===a.id);
    const sum=(k:'ticket'|'packageNet'|'vat'|'other')=>rows.reduce((n,r)=>n+r.split[k],0)/100;
    return {...a,packageNet:sum('packageNet'),vat:sum('vat'),package:sum('packageNet')+sum('vat'),ticket:sum('ticket'),other:sum('other'),total:rows.reduce((n,r)=>n+Math.round(r.amount*100),0)/100,count:rows.length};
  });
  const packageCash=accountGroups.reduce((n,a)=>n+a.package,0);
  const actualCash=cashRows.reduce((n,r)=>n+Math.round(r.amount*100),0)/100;
  const actualTicketCash=accountGroups.reduce((n,a)=>n+a.ticket,0);
  const allocatedVat=accountGroups.reduce((n,a)=>n+a.vat,0);
  const unallocatedCash=accountGroups.reduce((n,a)=>n+a.other,0);
  const unallocatedCount=cashRows.filter(r=>r.split.other!==0).length;
  const estimatedCount=cashRows.filter(r=>r.split.estimated).length;
  const reconcileDifference=Math.round((actualCash-accountGroups.reduce((n,a)=>n+a.package+a.ticket+a.other,0))*100)/100;
  const vatDocuments=invoices.filter(i=>i.status!=='cancelled'&&yearOf(i.issueDate)===year&&positive(i.vatAmount)>0);
  const issuedVat=vatDocuments.reduce((n,i)=>n+positive(i.vatAmount),0);
  const issuedVatGross=vatDocuments.reduce((n,i)=>n+positive(i.amount),0);
  const issuedVatBase=vatDocuments.reduce((n,i)=>n+positive(i.documentData?.vatBaseTHB??(i.vatRatePercent>0?i.vatAmount*100/i.vatRatePercent:i.subtotalAmount)),0);
  const vatByRate=Array.from(new Set(vatDocuments.map(i=>i.vatRatePercent))).sort((a,b)=>a-b).map(rate=>({rate,total:vatDocuments.filter(i=>i.vatRatePercent===rate).reduce((n,i)=>n+positive(i.vatAmount),0)}));
  const [showCashDetails,setShowCashDetails]=useState(false);
  const [cashFilter,setCashFilter]=useState('all');
  const detailRows=cashRows.filter(r=>cashFilter==='all'||r.destination===cashFilter).sort((a,b)=>b.p.paidAt.localeCompare(a.p.paidAt));

  // Ticket sales use issued document snapshots, not supplier costs or quotation estimates.
  const ticketRows=invoices.filter(i=>i.status!=='cancelled'&&yearOf(i.issueDate)===year&&(i.installment==='deposit'||i.installment==='full'||i.documentData?.kind==='ticket_added'||trackings.some(t=>activeAdditions(t).some(a=>a.invoiceId===i.id)))).map(i=>{
    const booking=bookingById.get(i.trackingId);
    const added=booking?.travelerAdditions?.find(a=>a.invoiceId===i.id);
    const batch=i.documentData?.ticketBatch;
    const full=i.installment==='full';
    const isAdded=i.documentData?.kind==='ticket_added'||Boolean(added);
    const round=(n:number)=>Math.round(n*100)/100;
    let fare:number|null=null,tax:number|null=null,source='missing';
    if(batch&&Number.isFinite(batch.fareTotalTHB)&&Number.isFinite(batch.airportTaxTotalTHB)&&batch.fareTotalTHB>=0&&batch.airportTaxTotalTHB>=0){
      fare=round(batch.fareTotalTHB);tax=round(batch.airportTaxTotalTHB);source='snapshot';
    }else if(!full&&booking){
      const f=isAdded&&added?positive(added.ticketPricePerPerson)*positive(added.passengerCount):!isAdded?positive(booking.ticketAmount):null;
      const t=isAdded&&added?positive(added.airportTaxPerPerson)*positive(added.passengerCount):!isAdded?positive(booking.airportTaxAmount):null;
      if(f!==null&&t!==null&&Math.abs(f+t-i.amount)<0.01){fare=round(f);tax=round(t);source='matched_booking';}
    }
    const total=full?(fare!==null&&tax!==null?round(fare+tax):null):round(positive(i.amount));
    const unallocated=total!==null?round(total-(fare??0)-(tax??0)):null;
    return {i,booking,batch,added,fare,tax,total,unallocated,source,full,isAdded};
  }).sort((a,b)=>b.i.issueDate.localeCompare(a.i.issueDate)||a.i.invoiceNo.localeCompare(b.i.invoiceNo));
  const fareSold=ticketRows.reduce((sum,r)=>sum+(r.fare??0),0);
  const taxSold=ticketRows.reduce((sum,r)=>sum+(r.tax??0),0);
  const totalTicketSold=ticketRows.reduce((sum,r)=>sum+(r.total??0),0);
  const unallocatedTicket=ticketRows.reduce((sum,r)=>sum+(r.unallocated??0),0);
  const missingFull=ticketRows.filter(r=>r.total===null).length;
  const [showTicketDetails,setShowTicketDetails]=useState(false);
  const [basicRate,setBasicRate]=useState(3);
  const [overrideRate,setOverrideRate]=useState(3);
  const [commissionScope,setCommissionScope]=useState<'bhutan'|'all'>('bhutan');
  const airlineName=(r:typeof ticketRows[number])=>r.batch?.airline||r.added?.airline||r.booking?.airline||'';
  const commissionEligible=(r:typeof ticketRows[number])=>r.fare!==null&&r.source!=='missing'&&(commissionScope==='all'||/bhutan airlines|tashi air|^kb$|^kb\b|ภูฏานแอร์ไลน์/i.test(airlineName(r).trim()));
  const commissionRows=ticketRows.filter(commissionEligible);
  const commissionFare=commissionRows.reduce((n,r)=>n+(r.fare??0),0);
  const commissionFor=(fare:number,rate:number)=>Math.round(fare*rate)/100;
  const basicEstimated=commissionRows.reduce((n,r)=>n+Math.round(commissionFor(r.fare??0,basicRate)*100),0)/100;
  const overrideEstimated=commissionRows.reduce((n,r)=>n+Math.round(commissionFor(r.fare??0,overrideRate)*100),0)/100;

  const months = (th ? MONTHS_TH : MONTHS_EN).map((label, index) => {
    const sold = soldThisYear.filter((item) => monthOf(item.saleDate) === index);
    const closed = closedThisYear.filter((item) => monthOf(item.closedDate) === index);
    return {
      label,
      sales: sold.reduce((sum, item) => sum + item.sales, 0),
      closedSales: closed.reduce((sum, item) => sum + item.sales, 0),
      expenses: closed.reduce((sum, item) => sum + item.totalCosts, 0),
      profit: closed.reduce((sum, item) => sum + item.profit, 0),
      count: sold.length,
      closedCount: closed.length,
    };
  });
  const maxMonthValue = Math.max(1, ...months.flatMap((month) => [month.sales, month.expenses, Math.max(0, month.profit)]));

  return <div className="sales-dashboard admin-stack">
    <section className="sales-dashboard-head">
      <div>
        <span className="eyebrow"><TrendingUp/> {th ? 'ภาพรวมธุรกิจ' : 'BUSINESS OVERVIEW'}</span>
        <h2>{th ? 'Dashboard ยอดขาย ค่าใช้จ่าย และกำไร' : 'Sales, expense and profit dashboard'}</h2>
        <p>{th ? 'กำไรจะแสดงเฉพาะงานที่ปิดจบแล้วเท่านั้น งานที่ยังดำเนินการจะแสดงเป็นยอดขายและยอดคงเหลือ' : 'Profit is recognized only after a customer case is closed. Open work shows sales and outstanding amounts only.'}</p>
      </div>
      <div className="dashboard-head-actions">
        <label><span>{th ? 'ปีรายงาน' : 'Report year'}</span><select value={year} onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setYear(Number(event.target.value))}>{years.map((item) => <option key={item} value={item}>{th ? item + 543 : item}</option>)}</select></label>
        <button className="primary-button" onClick={onOpenTracking}><ReceiptText/>{th ? 'เปิดติดตามลูกค้า' : 'Open customer tracking'}<ArrowRight/></button>
      </div>
    </section>

    <section className="dashboard-kpi-grid">
      <Kpi icon={CircleDollarSign} tone="green" label={th ? 'ยอดขายก่อน VAT ที่สร้างในปี' : 'Net sales booked this year'} value={formatTHB(allSales, language)} note={`${soldThisYear.length} ${th ? 'งาน' : 'jobs'}`}/>
      <Kpi icon={Plane} tone="blue" label={th ? 'ต้นทุนตั๋วและภาษีทั้งหมด' : 'Total airfare and tax cost'} value={formatTHB(allAirfare, language)} note={th ? 'รวมผู้เดินทางทุกชุด' : 'All passenger batches'}/>
      <Kpi icon={Landmark} tone="purple" label={th ? 'ค่า LAND ที่บันทึกแล้ว' : 'Recorded LAND payments'} value={formatTHB(allLand, language)} note={th ? 'แปลงเป็นเงินบาท ณ วันโอน' : 'THB at actual transfer rate'}/>
      <Kpi icon={WalletCards} tone="coral" label={th ? 'จ่ายออก / ต้นทุนรวม' : 'Total recorded expenses'} value={formatTHB(allExpenses, language)} note={th ? 'ตั๋ว + LAND + ต้นทุนอื่น' : 'Airfare + LAND + other costs'}/>
      <Kpi icon={Clock3} tone="amber" label={th ? 'ยอดงานที่ยังไม่ปิด' : 'Open job value'} value={formatTHB(openSales, language)} note={`${openThisYear.length} ${th ? 'งาน · ยังไม่รับรู้กำไร' : 'jobs · profit not recognized'}`}/>
      <Kpi icon={Coins} tone="emerald" label={th ? 'กำไรหลังหัก VAT (งานปิด)' : 'Closed-job profit after VAT'} value={formatTHB(closedProfit, language)} note={closedSales > 0 ? `${formatNumber((closedProfit / closedSales) * 100, 1)}% ${th ? 'ของยอดขายปิดงาน' : 'closed-job margin'}` : (th ? 'ยังไม่มีงานปิดในปีนี้' : 'No closed jobs this year')}/>
    </section>

    <section className="dashboard-panel" style={{minWidth:0}}>
      <div className="dashboard-panel-head"><div><span>{th?'กำไรงานปิดตามปีที่เลือก':'CLOSED-JOB PROFIT BY YEAR'}</span><h3>{th?'กำไรแยกบริษัท / เจ้านาย':'Company / owner profit allocation'}</h3><small>{th?'หลังหัก VAT และต้นทุนที่บันทึกแล้ว · ใช้ข้อมูลรับเงินจริงทุกปีของ Booking ที่ปิดในปีที่เลือก':'After VAT and recorded costs; uses all receipt dates for jobs closed in the selected year'}</small></div><Coins/></div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:12,margin:'14px 0'}}>
        {[[th?'กำไรบริษัท (จัดสรร)':'Company profit (allocated)',profitCompany],[th?'กำไรเจ้านาย (จัดสรร)':'Owner profit (allocated)',profitOwner],[th?'กำไรยังไม่จัดสรร':'Unallocated profit',profitUnallocated],[th?'TOTAL · กำไรรวมทั้งหมด':'TOTAL · Closed-job profit',closedProfit]].map(([label,value],index)=><article key={String(label)} style={{minWidth:0,padding:16,border:'1px solid #e6dccd',borderRadius:12,background:index===3?'#edf4ed':'#fffdf9'}}><small>{label}</small><div style={{fontSize:'clamp(19px,2vw,26px)',fontWeight:650,color:Number(value)<0?'#a23e32':'#315f50',overflowWrap:'anywhere',marginTop:8}}>{formatTHB(Number(value),language)}</div></article>)}
      </div>
      <p style={{fontSize:12,color:'#82776b'}}>{th?'ประมาณการจัดสรรกำไรตามสัดส่วนเงินรับก่อน VAT ที่ยืนยันบัญชีแล้ว แยกต้นทุนตั๋วและต้นทุนแพ็กเกจ ไม่ใช่กำไรตามบัญชีแยกนิติบุคคล หากยอดรับไม่ตรงกับยอดขาย หรือข้อมูลบัญชี/เงินคืนไม่ครบ ให้คงส่วนที่ไม่ทราบไว้ในยอดยังไม่จัดสรร ไม่ใช้บัญชีบน Invoice แทนบัญชีจริง':'Management allocation based on verified net receipts, separating airfare and package costs; not separate entity accounts. Unreconciled or unknown amounts remain unallocated.'}</p>
      <button className="ghost-button" type="button" onClick={()=>setShowProfitDetails(v=>!v)}>{showProfitDetails?(th?'ซ่อนรายละเอียด':'Hide details'):(th?'ดูกำไรแยกรายลูกค้า':'View profit allocation by customer')}</button>
      {showProfitDetails&&<div className="dashboard-table-scroll"><table className="dashboard-table"><thead><tr><th>{th?'ลูกค้า / ทริป':'Customer / trip'}</th><th>{th?'บริษัท':'Company'}</th><th>{th?'เจ้านาย':'Owner'}</th><th>{th?'ยังไม่จัดสรร':'Unallocated'}</th><th>Total</th></tr></thead><tbody>{closedProfitRows.map(r=><tr key={r.job.tracking.id}><td><b>{r.job.tracking.customerName}</b><small>{r.job.tracking.packageName}</small></td><td>{formatTHB(r.company,language)}</td><td>{formatTHB(r.owner,language)}</td><td>{formatTHB(r.unallocated,language)}</td><td><strong>{formatTHB(r.job.profit,language)}</strong></td></tr>)}</tbody></table></div>}
    </section>
    <section className="dashboard-panel" style={{minWidth:0}}>
      <div className="dashboard-panel-head"><div><span>{th?'ยอดขายตั๋วตามวันที่ออกใบแจ้งหนี้':'TICKET SALES BY INVOICE ISSUE DATE'}</span><h3>{th?'รายงานขายตั๋วเครื่องบิน · Fare / Tax / Total':'Air ticket sales · Fare / Tax / Total'}</h3><small>{th?'เฉพาะเอกสารที่ไม่ยกเลิก · รวม Invoice 1 ผู้เดินทางเพิ่ม และส่วนตั๋วใน Full Payment':'Non-cancelled invoices · including added travellers and ticket portion of full payment'}</small></div><Plane/></div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12,margin:'14px 0'}}>
        {[[th?'Fare · ค่าโดยสาร':'Fare',fareSold],[th?'Tax · ภาษีสนามบิน':'Airport tax',taxSold],[th?'Total · ยอดขายตั๋วรวม':'Total ticket sales',totalTicketSold]].map(([label,value],index)=><article key={String(label)} style={{padding:16,border:'1px solid #e6dccd',borderRadius:12,background:index===2?'#f5ecdc':'#fffdf9'}}><small>{label}</small><div style={{fontSize:24,fontWeight:600,color:'#59483b',marginTop:8}}>{formatTHB(Number(value),language)}</div></article>)}
      </div>
      <div style={{fontSize:13,color:'#82776b'}}>{ticketRows.length} {th?'เอกสารตั๋ว / Full Payment':'ticket / full-payment documents'} · {th?'ยอดขายตามเอกสาร ไม่ใช่ยอดเงินรับจริง และรวมอยู่ในยอดขายแพ็กเกจแล้ว ไม่บวกซ้ำ':'Invoiced sales, not cash received; already included in package sales.'}</div>
      {(Math.abs(unallocatedTicket)>=0.01||ticketRows.some(r=>r.source==='missing'))&&<p style={{fontSize:12,color:'#a23e32'}}>{th?'ยอดที่ยังแยก Fare/Tax ไม่ได้หรือส่วนต่างจากเอกสาร':'Unallocated fare/tax or document difference'}: {formatTHB(unallocatedTicket,language)}{missingFull>0?' · '+missingFull+(th?' Full Payment ไม่มีข้อมูลตั๋วแยก จึงยังไม่รวมยอดขายตั๋ว':' full payments lack ticket details and are excluded'):''}</p>}
      <div style={{borderTop:'1px solid #e6dccd',paddingTop:14,marginTop:14}}>
        <h3 style={{fontSize:17,margin:'0 0 8px'}}>{th?'ค่าตอบแทนสายการบิน · Commission / Overriding':'Airline remuneration · Commission / Overriding'}</h3>
        <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'end'}}>
          <label className="field"><span>{th?'สายการบินที่คำนวณ':'Airline scope'}</span><select value={commissionScope} onChange={e=>setCommissionScope(e.target.value as 'bhutan'|'all')}><option value="bhutan">Bhutan Airlines / KB</option><option value="all">{th?'ทุกสายการบิน (ประมาณการ)':'All airlines (estimate)'}</option></select></label>
          <label className="field" style={{maxWidth:150}}><span>Basic Commission %</span><input type="number" min="0" max="100" step=".1" value={basicRate} onChange={e=>setBasicRate(Math.min(100,Math.max(0,Number(e.target.value)||0)))}/></label>
          <label className="field" style={{maxWidth:150}}><span>Overriding %</span><input type="number" min="0" max="100" step=".1" value={overrideRate} onChange={e=>setOverrideRate(Math.min(100,Math.max(0,Number(e.target.value)||0)))}/></label>
        </div>
        <div className="open-cash-grid" style={{marginTop:12}}>
          <div><small>{th?'Fare ที่ใช้คำนวณ (ไม่รวม Tax)':'Eligible fare excluding tax'}</small><strong>{formatTHB(commissionFare,language)}</strong><small>{commissionRows.length} / {ticketRows.length} {th?'เอกสาร':'documents'}</small></div>
          <div><small>Basic Commission {basicRate}% · {th?'คาดการณ์':'Estimated'}</small><strong>{formatTHB(basicEstimated,language)}</strong></div>
          <div><small>Overriding {overrideRate}% · {th?'รอยืนยันสิทธิ์':'Conditional'}</small><strong>{formatTHB(overrideEstimated,language)}</strong></div>
          <div><small>{th?'TOTAL · ค่าตอบแทนคาดการณ์':'TOTAL · Potential remuneration'}</small><strong>{formatTHB(basicEstimated+overrideEstimated,language)}</strong></div>
        </div>
        <p style={{fontSize:12,color:'#82776b'}}>{th?'ประมาณการจาก Fare ในใบแจ้งหนี้ที่ไม่ยกเลิกตามปีที่เลือก ไม่รวม Airport Tax ไม่ได้ยืนยันการออกตั๋ว การคืนตั๋ว หรือการรับค่าตอบแทนจริง อัตราและขอบเขตปรับเพื่อดูประมาณการเท่านั้น ไม่บันทึกลงข้อมูลลูกค้า และไม่นำมาบวกกำไรรวมงานปิดจนกว่าจะตรวจสัญญาและยอดรับจริง เพื่อป้องกันนับค่าคอมซ้ำ':'Estimates based on non-cancelled invoiced fare, excluding airport tax. Issuance, refunds and actual commission receipt are not confirmed. Rates are report-only and do not change records or closed-job profit.'}</p>
      </div>
      <button type="button" className="ghost-button" style={{marginTop:12}} onClick={()=>setShowTicketDetails(v=>!v)}>{showTicketDetails?(th?'ซ่อนรายละเอียด':'Hide details'):(th?'ดูยอดขายตั๋วรายลูกค้า':'View ticket sales by customer')}</button>
      {showTicketDetails&&<div className="dashboard-table-scroll" style={{marginTop:12}}><table className="dashboard-table"><thead><tr><th>{th?'ลูกค้า / ทริป':'Customer / trip'}</th><th>Invoice / PNR</th><th>{th?'สายการบิน / จำนวน':'Airline / pax'}</th><th>Fare</th><th>Tax</th><th>Total</th><th>Basic {basicRate}%</th><th>ORC {overrideRate}%</th><th>{th?'แหล่งข้อมูล':'Source'}</th></tr></thead><tbody>{ticketRows.map(r=><tr key={r.i.id}><td><b>{r.booking?.customerName||'—'}</b><small>{r.booking?.packageName||''}</small><small>{r.booking?.travelStartDate?formatDate(r.booking.travelStartDate,language):''}</small></td><td>{r.i.invoiceNo}<small>{r.batch?.pnr||r.added?.pnr||r.booking?.flightPnr||'—'}</small><small>{formatDate(r.i.issueDate,language)}</small></td><td>{r.batch?.airline||r.added?.airline||r.booking?.airline||'—'}<small>{r.batch?.passengerCount??r.added?.passengerCount??r.booking?.passengerCount??'—'} {th?'ท่าน':'pax'}</small></td><td>{r.fare===null?'—':formatTHB(r.fare,language)}</td><td>{r.tax===null?'—':formatTHB(r.tax,language)}</td><td><strong>{r.total===null?'—':formatTHB(r.total,language)}</strong></td><td>{commissionEligible(r)?formatTHB(commissionFor(r.fare??0,basicRate),language):'—'}</td><td>{commissionEligible(r)?formatTHB(commissionFor(r.fare??0,overrideRate),language):'—'}</td><td>{r.source==='snapshot'?(th?'ข้อมูลจากเอกสาร':'Invoice snapshot'):r.source==='matched_booking'?(th?'เทียบยอด Booking ตรงกัน':'Matched booking total'):(th?'รอตรวจข้อมูล':'Needs review')}{r.unallocated!==null&&Math.abs(r.unallocated)>=0.01&&<small>{th?'ส่วนต่าง ':'Difference '}{formatTHB(r.unallocated,language)}</small>}</td></tr>)}</tbody><tfoot><tr><th colSpan={3}>{th?'รวม':'Total'}</th><th>{formatTHB(fareSold,language)}</th><th>{formatTHB(taxSold,language)}</th><th>{formatTHB(totalTicketSold,language)}</th><th>{formatTHB(basicEstimated,language)}</th><th>{formatTHB(overrideEstimated,language)}</th><th/></tr></tfoot></table></div>}
      <div style={{marginTop:14,paddingTop:12,borderTop:'1px solid #e6dccd'}}><small>{th?'ต้นทุนตั๋วตาม Booking ที่สร้างในปี (คนละฐานเวลากับยอดขายตาม Invoice)':'Recorded ticket costs by booking sale year (different date basis)'}</small><div style={{display:'flex',flexWrap:'wrap',gap:20,marginTop:8,fontSize:13}}><span>Fare: <b>{formatTHB(allFareCost,language)}</b></span><span>Tax: <b>{formatTHB(allTaxCost,language)}</b></span><span>Total: <b>{formatTHB(allAirfare,language)}</b></span></div></div>
    </section>
    <section className="dashboard-panel" style={{minWidth:0}}>
      <div className="dashboard-panel-head"><div><span>{th?'เงินรับจริงตามวันที่ชำระ':'ACTUAL RECEIPTS BY PAYMENT DATE'}</span><h3>{th?'รายงานแยกบัญชีรับเงิน':'Receiving account report'}</h3><small>{th?'ปีที่เลือก · รวมเงินคืนเป็นยอดติดลบ · ไม่ใช้บัญชีที่พิมพ์บน Invoice แทนหลักฐานรับเงินจริง':'Selected year · refunds deducted · verified actual destination only'}</small></div><Landmark/></div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:12,margin:'14px 0'}}>
        {accountGroups.map(a=><article key={a.id} style={{border:'1px solid #e6dccd',borderRadius:12,padding:14,background:'#fffdf9'}}><small>{a.label}</small><div style={{fontSize:22,fontWeight:600,margin:'6px 0',color:'#59483b'}}>{formatTHB(a.package,language)}</div><small>{th?'ค่าแพ็กเกจ / ค่าบริการ (รวม VAT ถ้ามี)':'Package / service (gross)'}</small><div style={{fontSize:12,marginTop:8}}>{th?'ค่าแพ็กเกจก่อน VAT':'Package net'}: {formatTHB(a.packageNet,language)}</div><div style={{fontSize:12}}>{th?'VAT จัดสรรตามเอกสาร':'Allocated VAT'}: {formatTHB(a.vat,language)}</div><div style={{fontSize:12,marginTop:8}}>{th?'ค่าตั๋ว':'Tickets'}: {formatTHB(a.ticket,language)}</div><div style={{fontSize:12}}>{th?'อื่น ๆ / ยังไม่แยกประเภท':'Other / unallocated'}: {formatTHB(a.other,language)}</div><div style={{fontWeight:600,fontSize:13,marginTop:8}}>{th?'รวมเข้าบัญชีสุทธิ':'Net account receipts'}: {formatTHB(a.total,language)}</div></article>)}
      </div>
      <div style={{display:'flex',flexWrap:'wrap',gap:24,padding:'12px 0',borderTop:'1px solid #e6dccd'}}><div><small>{th?'รวมค่าแพ็กเกจและค่าบริการรับจริง':'Total package and service receipts'}</small><h3>{formatTHB(packageCash,language)}</h3></div><div><small>{th?'รวมเงินรับจริงทุกช่องทาง':'Total net receipts, all channels'}</small><h3>{formatTHB(actualCash,language)}</h3></div></div>
      <div style={{display:'flex',flexWrap:'wrap',gap:24,fontSize:13,padding:'8px 0'}}><span>{th?'ค่าตั๋วรับจริงที่จัดสรรแล้ว':'Allocated ticket receipts'}: <b>{formatTHB(actualTicketCash,language)}</b></span><span>VAT ({th?'จัดสรร':'allocated'}): <b>{formatTHB(allocatedVat,language)}</b></span><span>{th?'ยอดยังไม่จัดสรร':'Unallocated'}: <b>{formatTHB(unallocatedCash,language)}</b> · {unallocatedCount} {th?'รายการ':'items'}</span></div><p style={{fontSize:12,color:reconcileDifference===0?'#187052':'#a23e32'}}>{th?'ตรวจยอดรวมทุกบัญชีกับเงินรับตามรายการ':'Reconciliation to transactions'}: {reconcileDifference===0?(th?'ตรงกัน':'Matched'):formatTHB(reconcileDifference,language)}</p><p style={{fontSize:12,color:'#82776b'}}>{th?'Full Payment และ VAT ที่ชำระบางส่วนจัดสรรตามสัดส่วนใบแจ้งหนี้ (ประมาณการ) ไม่ใช่การยืนยันส่วนที่โอนจริง · ยอดที่ขาดเอกสารหรือเกินเอกสารแยกเป็นยังไม่จัดสรร · ไม่อนุมานบัญชีจาก Invoice':'Partial full payments and VAT are allocated proportionally (estimate); unmatched or excess amounts remain unallocated. No inferred bank destination.'} {estimatedCount>0?(' · '+estimatedCount+(th?' รายการจัดสรรตามสัดส่วน':' proportionally allocated items')):''}</p>
      <button type="button" className="ghost-button" onClick={()=>setShowCashDetails(v=>!v)}>{showCashDetails?(th?'ซ่อนรายละเอียด':'Hide details'):(th?'ดูรายการรับเงินจริงรายลูกค้า':'Show receipt details')}</button>
      {showCashDetails&&<div style={{marginTop:12}}><select value={cashFilter} onChange={e=>setCashFilter(e.target.value)}><option value="all">{th?'ทุกบัญชี':'All accounts'}</option>{accountGroups.map(a=><option value={a.id} key={a.id}>{a.label}</option>)}</select><div className="dashboard-table-scroll"><table className="dashboard-table"><thead><tr><th>{th?'วันที่รับ':'Date'}</th><th>{th?'ลูกค้า':'Customer'}</th><th>{th?'เอกสาร / อ้างอิง':'Document / reference'}</th><th>{th?'บัญชีรับเงินจริง':'Actual account'}</th><th>{th?'ค่าตั๋ว':'Ticket'}</th><th>{th?'แพ็กเกจก่อน VAT':'Package net'}</th><th>VAT</th><th>{th?'ยังไม่จัดสรร':'Unallocated'}</th><th>{th?'จำนวนเงิน':'Amount'}</th></tr></thead><tbody>{detailRows.map(r=><tr key={r.p.id}><td>{formatDate(r.p.paidAt,language)}</td><td>{r.booking?.customerName||'—'}</td><td>{r.invoice?.invoiceNo||r.p.reference||'—'}<small>{r.p.type}</small></td><td>{accountGroups.find(a=>a.id===r.destination)?.label}</td><td>{formatTHB(r.split.ticket/100,language)}</td><td>{formatTHB(r.split.packageNet/100,language)}</td><td>{formatTHB(r.split.vat/100,language)}{r.split.estimated?' *':''}</td><td>{formatTHB(r.split.other/100,language)}</td><td>{formatTHB(r.amount,language)}</td></tr>)}</tbody></table></div></div>}
    </section>
    <section className="dashboard-panel" style={{minWidth:0}}>
      <div className="dashboard-panel-head"><div><span>{th?'VAT ตามวันที่ออกใบแจ้งหนี้':'VAT BY INVOICE ISSUE DATE'}</span><h3>{th?'สรุป VAT และยอดขายก่อนภาษี':'VAT and net sales'}</h3></div><ReceiptText/></div>
      <div className="open-cash-grid"><div><small>{th?'ฐาน VAT ตามเอกสาร':'Taxable base'}</small><strong>{formatTHB(issuedVatBase,language)}</strong></div><div><small>{th?'VAT ที่เรียกเก็บตาม Invoice':'Invoiced output VAT'}</small><strong>{formatTHB(issuedVat,language)}</strong></div><div><small>{th?'ยอดเอกสารที่มี VAT (รวมภาษี)':'Gross VAT-bearing invoices'}</small><strong>{formatTHB(issuedVatGross,language)}</strong></div><div><small>{th?'อัตรา VAT ที่ใช้จริง':'Applied VAT rates'}</small><strong>{vatByRate.length?vatByRate.map(x=>x.rate+'%').join(' / '):'—'}</strong></div></div>
      {vatByRate.map(x=><p key={x.rate} style={{fontSize:13}}>VAT {x.rate}% · {formatTHB(x.total,language)}</p>)}
      <p style={{fontSize:12,color:'#82776b'}}>{th?'ยอดนี้เป็นภาษีขายตามใบแจ้งหนี้ ไม่ใช่ยอดนำส่งสรรพากรจริง ซึ่งต้องมีข้อมูลภาษีซื้อ ใบลดหนี้ และหลักฐานการยื่นชำระเพิ่มเติม':'This is invoiced output VAT, not actual tax remitted. Input VAT, credit notes and filing evidence are not recorded here.'}</p>
      <div className="dashboard-table-scroll"><table className="dashboard-table"><thead><tr><th>{th?'ลูกค้า':'Customer'}</th><th>Invoice</th><th>VAT %</th><th>VAT</th><th>{th?'บัญชีบนเอกสาร':'Invoice account'}</th></tr></thead><tbody>{vatDocuments.map(i=><tr key={i.id}><td>{bookingById.get(i.trackingId)?.customerName||'—'}</td><td>{i.invoiceNo}</td><td>{i.vatRatePercent}%</td><td>{formatTHB(i.vatAmount,language)}</td><td>{i.paymentAccountType==='company'?(th?'บริษัท':'Company'):(th?'เจ้านาย':'Owner')}</td></tr>)}</tbody></table></div>
    </section>
    <section className="dashboard-two-column dashboard-finance-row">
      <div className="dashboard-panel expense-breakdown-panel">
        <div className="dashboard-panel-head"><div><span>{th ? 'ค่าใช้จ่ายที่บันทึกในปี' : 'YEAR EXPENSE BREAKDOWN'}</span><h3>{formatTHB(allExpenses, language)}</h3></div><WalletCards/></div>
        <div className="expense-breakdown-list">
          <ExpenseRow icon={Plane} label={th ? 'Fare · ต้นทุนค่าโดยสาร' : 'Fare cost'} value={allFareCost} total={allExpenses} language={language}/>
          <ExpenseRow icon={ReceiptText} label={th ? 'Tax · ภาษีสนามบิน' : 'Airport tax cost'} value={allTaxCost} total={allExpenses} language={language}/>
          <ExpenseRow icon={Landmark} label={th ? 'ค่า LAND ที่โอนจริง' : 'Actual LAND payment'} value={allLand} total={allExpenses} language={language}/>
          <ExpenseRow icon={ReceiptText} label={th ? 'ต้นทุนบริการเพิ่มเติม' : 'Other service costs'} value={allOther} total={allExpenses} language={language}/>
        </div>
        <div className="dashboard-profit-equation"><span>{th ? 'ยอดขายรวม VAT (งานปิด)' : 'Closed gross sales'}<b>{formatTHB(closedGross, language)}</b></span><i>−</i><span>VAT<b>{formatTHB(closedVat,language)}</b></span><i>−</i><span>{th ? 'จ่ายออกทั้งหมด' : 'Total expenses'}<b>{formatTHB(closedExpenses, language)}</b></span><i>=</i><span className="profit"><em>{th ? 'กำไรหลัง VAT' : 'Profit after VAT'}</em><strong>{formatTHB(closedProfit, language)}</strong></span></div>
      </div>
      <div className="dashboard-panel open-cash-panel">
        <div className="dashboard-panel-head"><div><span>{th ? 'กระแสเงินของงานที่ยังดำเนินการ' : 'OPEN-WORK CASH FLOW'}</span><h3>{formatTHB(openSales, language)}</h3></div><FileClock/></div>
        <div className="open-cash-grid"><div><small>{th ? 'รับชำระแล้ว' : 'Received'}</small><strong>{formatTHB(openReceived, language)}</strong></div><div><small>{th ? 'ยอดคงเหลือเรียกเก็บ' : 'Outstanding'}</small><strong>{formatTHB(openOutstanding, language)}</strong></div><div><small>{th ? 'ค่าตั๋วที่บันทึกแล้ว' : 'Recorded airfare'}</small><strong>{formatTHB(openThisYear.reduce((sum, item) => sum + item.airfare, 0), language)}</strong></div><div><small>{th ? 'LAND ที่บันทึกแล้ว' : 'Recorded LAND'}</small><strong>{formatTHB(openThisYear.reduce((sum, item) => sum + item.land, 0), language)}</strong></div></div>
        <div className="dashboard-info-note"><Clock3/><span>{th ? 'ส่วนนี้ยังไม่แสดงกำไร แม้ระบบจะมีต้นทุนบางส่วนแล้ว กำไรจะย้ายไปส่วน “กำไรจริง” เมื่อกดปิดจบงานเท่านั้น' : 'Profit is intentionally hidden here even when some costs are known. It moves to realized profit only after the case is closed.'}</span></div>
      </div>
    </section>

    <section className="dashboard-panel monthly-dashboard-panel">
      <div className="dashboard-panel-head"><div><span>{th ? 'แยกตามเดือน' : 'MONTHLY VIEW'}</span><h3>{th ? `ยอดขายและกำไร ปี ${year + 543}` : `Sales and profit ${year}`}</h3></div><CalendarDays/></div>
      <div className="monthly-legend"><span><i className="sales"/>{th ? 'ยอดขายที่สร้าง' : 'Booked sales'}</span><span><i className="expense"/>{th ? 'ค่าใช้จ่ายงานปิด' : 'Closed expenses'}</span><span><i className="profit"/>{th ? 'กำไรงานปิด' : 'Closed profit'}</span></div>
      <div className="monthly-chart">{months.map((month) => <div className="month-chart-row" key={month.label}>
        <span className="month-label">{month.label}</span>
        <div className="month-bars">
          <div className="month-bar sales" style={{ width: `${Math.max(month.sales > 0 ? 2 : 0, (month.sales / maxMonthValue) * 100)}%` }}><span>{month.sales > 0 ? formatNumber(month.sales, 0) : ''}</span></div>
          <div className="month-bar expense" style={{ width: `${Math.max(month.expenses > 0 ? 2 : 0, (month.expenses / maxMonthValue) * 100)}%` }}><span>{month.expenses > 0 ? formatNumber(month.expenses, 0) : ''}</span></div>
          <div className="month-bar profit" style={{ width: `${Math.max(month.profit > 0 ? 2 : 0, (Math.max(0, month.profit) / maxMonthValue) * 100)}%` }}><span>{month.profit > 0 ? formatNumber(month.profit, 0) : ''}</span></div>
        </div>
        <span className="month-count">{month.count} / {month.closedCount}</span>
      </div>)}</div>
      <div className="monthly-chart-foot"><span>{th ? 'ตัวเลขท้ายแถว: งานขาย / งานปิด' : 'End values: booked jobs / closed jobs'}</span></div>
    </section>

    <section className="dashboard-panel dashboard-table-panel">
      <div className="dashboard-panel-head"><div><span>{th ? 'รายการปิดจบแล้ว' : 'CLOSED JOBS'}</span><h3>{th ? 'กำไรจริงรายลูกค้า' : 'Realized profit by customer'}</h3></div><CheckCircle2/></div>
      {closedThisYear.length === 0 ? <DashboardEmpty text={th ? 'ยังไม่มีงานที่ปิดจบในปีนี้' : 'No closed jobs in this year'}/> : <div className="dashboard-table-scroll"><table className="dashboard-table"><thead><tr><th>{th ? 'ลูกค้า / โปรแกรม' : 'Customer / package'}</th><th>{th ? 'ปิดงาน' : 'Closed'}</th><th>{th ? 'ยอดรวม VAT' : 'Gross sales'}</th><th>VAT</th><th>{th ? 'ยอดก่อน VAT' : 'Net sales'}</th><th>{th ? 'ตั๋ว+ภาษี' : 'Airfare+tax'}</th><th>LAND</th><th>{th ? 'ต้นทุนอื่น' : 'Other costs'}</th><th>{th ? 'กำไรจริง' : 'Profit'}</th></tr></thead><tbody>{closedThisYear.sort((a, b) => (b.closedDate || '').localeCompare(a.closedDate || '')).map((item) => <tr key={item.tracking.id}><td><b>{item.tracking.customerName || item.tracking.opportunityName}</b><small>{item.tracking.packageName} · {item.tracking.passengerCount + activeAdditions(item.tracking).reduce((sum, entry) => sum + positive(entry.passengerCount), 0)} {th ? 'ท่าน' : 'pax'}</small></td><td>{formatDate(item.closedDate, language)}</td><td>{formatTHB(item.gross,language)}</td><td>{formatTHB(item.vat,language)}</td><td>{formatTHB(item.sales, language)}</td><td>{formatTHB(item.airfare, language)}</td><td>{formatTHB(item.land, language)}</td><td>{formatTHB(item.otherCosts, language)}</td><td className={item.profit >= 0 ? 'positive' : 'negative'}><strong>{formatTHB(item.profit, language)}</strong></td></tr>)}</tbody></table></div>}
    </section>

    <section className="dashboard-panel dashboard-table-panel open-jobs-panel">
      <div className="dashboard-panel-head"><div><span>{th ? 'รายการที่ยังไม่ปิดจบ' : 'OPEN JOBS'}</span><h3>{th ? 'ยอดขายคงค้างและงานถัดไป' : 'Open sales and next actions'}</h3></div><Clock3/></div>
      {openThisYear.length === 0 ? <DashboardEmpty text={th ? 'ไม่มีงานค้างในปีนี้' : 'No open jobs in this year'}/> : <div className="dashboard-table-scroll"><table className="dashboard-table"><thead><tr><th>{th ? 'ลูกค้า / โปรแกรม' : 'Customer / package'}</th><th>{th ? 'สถานะ' : 'Status'}</th><th>{th ? 'วันเดินทาง' : 'Travel date'}</th><th>{th ? 'ยอดขาย' : 'Sales'}</th><th>{th ? 'รับแล้ว' : 'Received'}</th><th>{th ? 'คงเหลือ' : 'Outstanding'}</th><th>{th ? 'งานถัดไป' : 'Next action'}</th></tr></thead><tbody>{openThisYear.sort((a, b) => (a.tracking.travelStartDate || '9999').localeCompare(b.tracking.travelStartDate || '9999')).map((item) => <tr key={item.tracking.id}><td><b>{item.tracking.customerName || item.tracking.opportunityName}</b><small>{item.tracking.packageName} · {item.tracking.passengerCount + activeAdditions(item.tracking).reduce((sum, entry) => sum + positive(entry.passengerCount), 0)} {th ? 'ท่าน' : 'pax'}</small></td><td><span className="dashboard-status-pill">{journeyLabel(item.tracking, th)}</span></td><td>{formatDate(item.tracking.travelStartDate, language)}</td><td>{formatTHB(item.sales, language)}</td><td>{formatTHB(item.received, language)}</td><td><strong>{formatTHB(item.outstanding, language)}</strong></td><td><b>{item.tracking.nextAction || (th ? 'ตรวจสอบขั้นตอนถัดไป' : 'Review next step')}</b><small>{item.tracking.nextActionDueDate ? formatDate(item.tracking.nextActionDueDate, language) : (th ? 'ยังไม่กำหนด Deadline' : 'No deadline')}</small></td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}

function Kpi({ icon: Icon, tone, label, value, note }: { icon: React.ComponentType<any>; tone: string; label: string; value: string; note: string }) {
  return <article className={`dashboard-kpi ${tone}`}><span className="dashboard-kpi-icon"><Icon/></span><div><small>{label}</small><strong>{value}</strong><em>{note}</em></div></article>;
}

function ExpenseRow({ icon: Icon, label, value, total, language }: { icon: React.ComponentType<any>; label: string; value: number; total: number; language: 'th' | 'en' }) {
  const percent = total > 0 ? Math.min(100, (value / total) * 100) : 0;
  return <div className="expense-row"><span className="expense-row-icon"><Icon/></span><div><span><b>{label}</b><strong>{formatTHB(value, language)}</strong></span><div><i style={{ width: `${percent}%` }}/></div></div></div>;
}

function DashboardEmpty({ text }: { text: string }) {
  return <div className="dashboard-empty"><Banknote/><span>{text}</span></div>;
}
