import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, CheckCircle2, CircleDot, Copy, Eye, Globe2, MonitorSmartphone, MousePointerClick,
  Megaphone, Radio, RefreshCw, Save, Send, Server, Settings2, Tags, Target, UserCheck, UsersRound, Wifi,
} from 'lucide-react';
import { CustomerTracking, QuotationRecord, TourPackage, User } from '../types';
import { supabaseAuth } from '../lib/supabase';

interface LiveVisitor {
  sessionId:string|null;
  visitorId:string|null;
  pagePath:string;
  packageSlug:string;
  source:string;
  campaign:string;
  device:'Mobile'|'Desktop'|string;
  lastSeenAt:string;
  lastSeenSeconds:number;
  eventName:string;
}
interface RealtimeSnapshot {
  liveSessions:number;
  liveVisitors:LiveVisitor[];
  liveWindowSeconds:number;
  heartbeatSeconds:number;
  pollSeconds:number;
  storageReady?:boolean;
  error?:{code:string;message:string}|null;
}
interface Summary {
  periodDays:number;
  trackingConfigured:boolean;
  trackingStorageReady:boolean;
  trackingMode:'service_role'|'rls_fallback'|'missing'|string;
  trackingError?:{code:string;message:string}|null;
  liveSessions:number;
  liveVisitors:LiveVisitor[];
  liveWindowSeconds:number;
  uniqueVisitors:number;
  pageViews:number;
  packageViews:number;
  packageViewVisitors:number;
  lineClicks:number;
  lineClickVisitors:number;
  websiteLeads:number;
  lineFriends:number;
  lineFriendVisitors:number;
  lineFriendsWithoutTracking:number;
  visitorsNoLineClick:number;
  packageVisitorsNoLineClick:number;
  lineClickVisitorsNoFriend:number;
  lineConfigured:boolean;
  lineBasicIdConfigured:boolean;
  metaPixelConfigured:boolean;
  metaCapiConfigured:boolean;
  metaTestEventConfigured:boolean;
  metaPixelIdMasked:string|null;
  googleAdsVisitors:number;
  googleTagConfigured:boolean;
  ga4Configured:boolean;
  googleAdsConfigured:boolean;
  googleAdsLineConversionConfigured:boolean;
  googleAdsLeadConversionConfigured:boolean;
  googleTagIdMasked:string|null;
  ga4IdMasked:string|null;
  googleAdsIdMasked:string|null;
}
interface PriceRow { id:string; name:string; nights:number; override:null|{visible:boolean;price_override_thb:number|null}; }
interface AudiencePreset { id:string; name:string; count:number; source:string; intent:string; futureMeta:string; description:string; }
interface AudienceData { days:number; tagStorageReady:boolean; sources:{website:boolean;line:boolean;crm:boolean;meta:boolean}; audiences:AudiencePreset[]; tags:{tag:string;count:number;source:'website'|'line'}[]; note:string; }

interface MetaAudienceRecipe {
  id:string;
  name:string;
  priority:'เริ่มก่อน'|'แนะนำ'|'High Intent'|'Phase 2';
  source:string;
  retention:string;
  rule:string;
  use:string;
  exclude?:string;
  note?:string;
}

const META_AUDIENCE_RECIPES:MetaAudienceRecipe[]=[
  {id:'all_visitors_30',name:'BC | Website Visitors | 30D',priority:'เริ่มก่อน',source:'Website',retention:'30 วัน',rule:'Include: All website visitors',use:'Retarget คนที่เคยเข้าเว็บด้วย Content, Package, High Season',exclude:'แยก High Intent ออกไปยิงชุดเฉพาะได้'},
  {id:'package_viewers_30',name:'BC | Package Viewers | 30D',priority:'เริ่มก่อน',source:'Website Event',retention:'30 วัน',rule:'Include Event: ViewContent',use:'ยิงแพ็กเกจ, รีวิว, จุดเด่นทริป, ราคาเริ่มต้น',exclude:'แนะนำ Exclude: BC | LINE Intent | 14D'},
  {id:'line_intent_14',name:'BC | LINE Intent | 14D',priority:'High Intent',source:'Website Event',retention:'14 วัน',rule:'Include Event: LineAddFriendClick',use:'กลุ่ม Intent สูง — CTA ให้ทัก LINE, ปรึกษาทริป, เช็กวันเดินทาง',note:'Event นี้มาจากการกดปุ่ม LINE บน BhutanCenter.org ไม่ใช่ LINE userId'},
  {id:'lead_30',name:'BC | Website Leads | 30D',priority:'แนะนำ',source:'Website Event',retention:'30 วัน',rule:'Include Event: Lead',use:'Follow-up คนที่ส่งฟอร์มแล้ว แต่ยังไม่ปิดการขาย',exclude:'ตอนสร้าง Acquisition Campaign สามารถใช้กลุ่มนี้เป็น Exclusion'},
  {id:'visa_interest_30',name:'BC | Visa Interest | 30D',priority:'แนะนำ',source:'Website URL',retention:'30 วัน',rule:'Include people who visited URL containing: /visa',use:'ยิง Content เรื่อง Visa, SDF, ขั้นตอนเดินทาง แล้วพากลับเข้า Package/LINE'},
  {id:'customer_exclusion',name:'BC | Confirmed-Paid | Exclusion',priority:'Phase 2',source:'CRM / Customer List',retention:'ตามข้อมูลลูกค้า',rule:'Customer List จากข้อมูลติดต่อที่ได้รับอนุญาต หรือ Purchase event เมื่อเชื่อม Payment',use:'Exclude ลูกค้าที่ซื้อแล้วออกจากแคมเปญหาลูกค้าใหม่',note:'ไม่ใช้ LINE userId ส่งเข้า Meta โดยตรง — Phase ต่อไปค่อย Sync จาก CRM อย่างปลอดภัย'},
];

interface IntegrationSettings { storageReady:boolean; storageError?:{code:string;message:string}|null; meta:{enabled:boolean;pixelId:string;pixelIdMasked:string|null;testEventCode:string;testEventConfigured:boolean;capiConfigured:boolean;accessTokenMasked:string|null;secretStorageReady:boolean;tokenSource:string;source:string;updatedAt:string|null;lastTestAt:string|null;lastTestOk:boolean|null;lastTestMessage:string|null;lastTestEventsReceived:number}; line:{enabled:boolean;url:string;source:string;updatedAt:string|null}; }

type MarketingTab = 'overview' | 'realtime' | 'audience' | 'funnel' | 'meta' | 'google' | 'website' | 'line' | 'seo';
const MARKETING_TAB_PATHS: Record<MarketingTab, string> = {
  overview: '/admin/marketing',
  realtime: '/admin/marketing/realtime',
  audience: '/admin/marketing/audience',
  funnel: '/admin/marketing/funnel',
  meta: '/admin/marketing/meta',
  google: '/admin/marketing/google',
  website: '/admin/marketing/website',
  line: '/admin/marketing/line',
  seo: '/admin/marketing/seo',
};
function marketingTabFromPath(pathname:string): MarketingTab {
  const path=pathname.replace(/\/+$/,'');
  if(path.startsWith('/admin/marketing/realtime')) return 'realtime';
  if(path.startsWith('/admin/marketing/audience')) return 'audience';
  if(path.startsWith('/admin/marketing/funnel')) return 'funnel';
  if(path.startsWith('/admin/marketing/meta')) return 'meta';
  if(path.startsWith('/admin/marketing/google')) return 'google';
  if(path.startsWith('/admin/marketing/website')) return 'website';
  if(path.startsWith('/admin/marketing/line')) return 'line';
  if(path.startsWith('/admin/marketing/seo')) return 'seo';
  return 'overview';
}

async function authHeaders(){
  const session = await supabaseAuth.getSession();
  return { 'Content-Type':'application/json', Authorization:`Bearer ${session?.access_token || ''}` };
}

const titleByTab:Record<MarketingTab,string> = {
  overview:'ภาพรวมการตลาด', realtime:'ผู้เข้าชมเรียลไทม์', audience:'Audience & Tags', funnel:'Funnel & Retargeting', meta:'Facebook Pixel', google:'Google Analytics & Ads', website:'เว็บไซต์', line:'LINE OA', seo:'SEO',
};

export function GrowthWorkspace({ currentPath, onNavigateTab, staging = false, currentUser, packages, trackings, quotations, onBack, onLogout }:{ currentPath?:string; onNavigateTab?:(path:string)=>void; staging?:boolean; currentUser:User; packages:TourPackage[]; trackings:CustomerTracking[]; quotations:QuotationRecord[]; onBack:()=>void; onLogout:()=>void; }){
  const [tab,setTab]=useState<MarketingTab>(()=>marketingTabFromPath(typeof window!=='undefined'?window.location.pathname:'/admin/marketing'));
  const [summary,setSummary]=useState<Summary|null>(null);
  const [realtime,setRealtime]=useState<RealtimeSnapshot|null>(null);
  const [audience,setAudience]=useState<AudienceData|null>(null);
  const [prices,setPrices]=useState<PriceRow[]>([]);
  const [loading,setLoading]=useState(false);
  const [message,setMessage]=useState('');
  const [notice,setNotice]=useState('');
  const [periodDays,setPeriodDays]=useState<7|30|90>(30);
  const [integrations,setIntegrations]=useState<IntegrationSettings|null>(null);
  const [metaPixelId,setMetaPixelId]=useState('');
  const [metaTestEventCode,setMetaTestEventCode]=useState('');
  const [metaEnabled,setMetaEnabled]=useState(false);
  const [metaAccessToken,setMetaAccessToken]=useState('');
  const [metaTesting,setMetaTesting]=useState(false);
  const [metaTestResult,setMetaTestResult]=useState<{ok:boolean;message:string;eventsReceived?:number;fbtraceId?:string|null;diagnostics?:{graphVersion?:string;datasetId?:string;testEventCodeUsed?:string;clientIpDetected?:boolean;clientIpMasked?:string;userAgentDetected?:boolean;eventSourceUrl?:string;partnerAgent?:string}}|null>(null);
  const [lineOaUrl,setLineOaUrl]=useState('https://lin.ee/qQQMmYIt');
  const [lineMode,setLineMode]=useState<'text'|'image'|'card'>('text');
  const [broadcastName,setBroadcastName]=useState('LINE Broadcast');
  const [imageUrl,setImageUrl]=useState('');
  const [imagePreviewUrl,setImagePreviewUrl]=useState('');
  const [imageCaption,setImageCaption]=useState('');
  const [cardTitle,setCardTitle]=useState('เที่ยวภูฏานกับ Bhutan Center');
  const [cardBody,setCardBody]=useState('วางแผนทริปส่วนตัวได้ ทั้งตั๋วบิน วีซ่า โรงแรม และโปรแกรมเดินทาง');
  const [cardImageUrl,setCardImageUrl]=useState('');
  const [cardButtonLabel,setCardButtonLabel]=useState('คุยใน LINE');
  const [cardButtonUrl,setCardButtonUrl]=useState('https://lin.ee/qQQMmYIt');
  const [cardAltText,setCardAltText]=useState('Bhutan Center LINE card');

  async function copyAudienceText(text:string,label='ข้อมูล'){
    try{
      await navigator.clipboard.writeText(text);
      setNotice(`คัดลอก ${label} แล้ว`);
    }catch{
      setNotice(`คัดลอกไม่สำเร็จ · ${text}`);
    }
  }

  useEffect(()=>{if(currentPath)setTab(marketingTabFromPath(currentPath));},[currentPath]);


  async function refreshRealtime(){
    if(staging)return;
    try {
      const headers=await authHeaders();
      const res=await fetch('/api/marketing/realtime',{headers,cache:'no-store'});
      if(!res.ok) return;
      const data=await res.json() as RealtimeSnapshot;
      setRealtime(data);
    } catch {}
  }

  async function refresh(){
    if(staging){setPrices(prev=>packages.map(p=>prev.find(v=>v.id===p.id)||{id:p.id,name:p.name,nights:p.nights,override:null}));setNotice('STAGING: แสดง Funnel จาก CRM · สถิติเข้าเว็บและบริการภายนอกไม่ได้เชื่อมต่อ ตัวเลขภายนอกที่เป็น 0 ไม่ใช่สถิติจริง');return;}
    setLoading(true); setNotice('');
    try {
      const headers=await authHeaders();
      const [a,b,c,d]=await Promise.all([
        fetch(`/api/marketing/summary?days=${periodDays}`,{headers}),
        fetch('/api/website/prices',{headers}),
        fetch(`/api/marketing/audiences?days=${periodDays}`,{headers}),
        fetch('/api/marketing/integrations',{headers}),
      ]);
      if(a.ok){
        setSummary(await a.json());
      }else{
        const j=await a.json().catch(()=>({}));
        setNotice(`Realtime API ยังไม่พร้อม: ${j.error||`HTTP ${a.status}`}`);
      }
      if(b.ok){const j=await b.json();setPrices(j.packages||[]);}
      if(c.ok)setAudience(await c.json());
      if(d.ok){
        const j=await d.json() as IntegrationSettings;
        setIntegrations(j);
        setMetaPixelId(j.meta?.pixelId||'');
        setMetaTestEventCode(j.meta?.testEventCode||'');
        setMetaEnabled(Boolean(j.meta?.enabled));
        setLineOaUrl(j.line?.url||'https://lin.ee/qQQMmYIt');
      }
    } finally { setLoading(false); }
  }
  useEffect(()=>{ refresh(); },[periodDays]);
  useEffect(()=>{
    if(tab!=='realtime' && tab!=='overview') return;
    refreshRealtime();
    const intervalMs=tab==='realtime'?2_000:5_000;
    const timer=window.setInterval(()=>{ refreshRealtime(); },intervalMs);
    return()=>window.clearInterval(timer);
  },[tab]);
  useEffect(()=>{
    if(tab!=='realtime') return;
    const timer=window.setInterval(()=>{ refresh(); },30_000);
    return()=>window.clearInterval(timer);
  },[tab,periodDays]);

  const sales=useMemo(()=>{
    const cutoff=Date.now()-(periodDays*24*60*60*1000);
    const periodRows=trackings.filter((x)=>{
      const time=Date.parse(x.createdAt || x.updatedAt || '');
      return !Number.isFinite(time) || time>=cutoff;
    });
    const quoteSent=periodRows.filter((x)=>Boolean(x.quotationSentAt) || ['quote_sent','won','completed'].includes(x.status)).length;
    const confirmed=periodRows.filter((x)=>Boolean(x.bookingConfirmedAt) || ['won','completed'].includes(x.status)).length;
    const paid=periodRows.filter((x)=>Boolean(x.firstPaymentReceivedAt || x.fullPaymentReceivedAt) || x.status==='completed').length;
    return {
      leads:periodRows.length,
      quoteSent,
      confirmed,
      paid,
      trackingNoQuote:Math.max(0,periodRows.length-quoteSent),
      quoteNoConfirm:Math.max(0,quoteSent-confirmed),
      confirmedNoPaid:Math.max(0,confirmed-paid),
      quotes:quotations.length,
    };
  },[trackings,quotations,periodDays]);

  const broadcastReady = useMemo(() => {
    if (lineMode === 'text') return Boolean(message.trim());
    if (lineMode === 'image') return /^https?:\/\//i.test(imageUrl.trim());
    return Boolean(cardTitle.trim() && cardBody.trim() && cardButtonLabel.trim() && /^https?:\/\//i.test(cardButtonUrl.trim()));
  }, [lineMode, message, imageUrl, cardTitle, cardBody, cardButtonLabel, cardButtonUrl]);

  useEffect(() => {
    if (!cardButtonUrl.trim()) setCardButtonUrl(lineOaUrl || 'https://lin.ee/qQQMmYIt');
  }, [lineOaUrl]);

  async function savePrice(row:PriceRow, price:string, visible:boolean){
    if(staging){setPrices(prev=>prev.map(p=>p.id===row.id?{...p,override:{visible,price_override_thb:price.trim()===''?null:Number(price)}}:p));setNotice('STAGING: บันทึกราคาในหน้านี้เท่านั้น ไม่เปลี่ยนเว็บไซต์จริง');return;}
    const headers=await authHeaders();
    const res=await fetch('/api/website/prices',{method:'POST',headers,body:JSON.stringify({package_id:row.id,price_override_thb:price===''?null:Number(price),visible})});
    const json=await res.json().catch(()=>({}));
    if(!res.ok){setNotice(json.error||'บันทึกไม่สำเร็จ');return;}
    setNotice('บันทึกราคาเว็บไซต์แล้ว'); refresh();
  }

  async function saveMetaSettings(){
    if(staging){setNotice('STAGING: ไม่ส่งการตั้งค่าไปยัง Meta');return false;}
    const headers=await authHeaders();
    const res=await fetch('/api/marketing/integrations',{method:'POST',headers,body:JSON.stringify({section:'meta',pixelId:metaPixelId,testEventCode:metaTestEventCode,enabled:metaEnabled,accessToken:metaAccessToken})});
    const json=await res.json().catch(()=>({}));
    if(!res.ok){setNotice(json.error||'บันทึก Meta Pixel ไม่สำเร็จ');return false;}
    setMetaAccessToken('');
    setNotice(json.message||'บันทึก Meta Pixel แล้ว');
    await refresh();
    return true;
  }

  async function sendMetaTestEvent(){
    if(staging){setNotice('STAGING: จำลอง Test Event เท่านั้น ไม่ส่งข้อมูลภายนอก');return;}
    setMetaTesting(true); setMetaTestResult(null);
    try{
      const saved=await saveMetaSettings();
      if(!saved) return;
      const headers=await authHeaders();
      const res=await fetch('/api/marketing/meta-test',{method:'POST',headers,body:JSON.stringify({})});
      const json=await res.json().catch(()=>({}));
      const result={ok:Boolean(res.ok&&json.ok),message:String(json.message||json.error||'Meta Test Event ไม่สำเร็จ'),eventsReceived:Number(json.eventsReceived||0),fbtraceId:json.fbtraceId||null,diagnostics:json.diagnostics||undefined};
      setMetaTestResult(result);
      setNotice(result.ok?result.message:`Test Event ไม่ผ่าน: ${result.message}`);
      await refresh();
    }finally{ setMetaTesting(false); }
  }

  async function saveLineSettings(){
    if(staging){setNotice('STAGING: ทดลองแก้ลิงก์เท่านั้น');return;}
    const headers=await authHeaders();
    const res=await fetch('/api/marketing/integrations',{method:'POST',headers,body:JSON.stringify({section:'line',lineUrl:lineOaUrl})});
    const json=await res.json().catch(()=>({}));
    if(!res.ok){setNotice(json.error||'บันทึกลิงก์ LINE ไม่สำเร็จ');return;}
    setNotice(json.message||'บันทึกลิงก์ LINE OA แล้ว');
    await refresh();
  }

  async function broadcast(){
    if(staging){setNotice('STAGING: จำลอง Broadcast เท่านั้น ไม่มีการส่งข้อความจริง');return;}
    const payload:Record<string, any> = { mode: lineMode, name: broadcastName.trim() || 'LINE Broadcast' };
    if(lineMode==='text'){
      if(!message.trim()) return;
      payload.text = message.trim();
    }
    if(lineMode==='image'){
      if(!/^https?:\/\//i.test(imageUrl.trim())){ setNotice('กรุณาใส่ลิงก์รูปภาพแบบ https://'); return; }
      payload.imageUrl = imageUrl.trim();
      payload.previewImageUrl = (imagePreviewUrl.trim() || imageUrl.trim());
      payload.caption = imageCaption.trim();
    }
    if(lineMode==='card'){
      if(!cardTitle.trim() || !cardBody.trim() || !cardButtonLabel.trim() || !/^https?:\/\//i.test(cardButtonUrl.trim())){
        setNotice('กรุณากรอกข้อมูลการ์ดให้ครบ และ CTA URL ต้องเป็น https://');
        return;
      }
      payload.title = cardTitle.trim();
      payload.body = cardBody.trim();
      payload.buttonLabel = cardButtonLabel.trim();
      payload.buttonUrl = cardButtonUrl.trim();
      payload.imageUrl = cardImageUrl.trim();
      payload.altText = cardAltText.trim();
    }
    if(!window.confirm('ยืนยันส่ง Broadcast นี้ไปยัง LINE Contact ที่เป็นเพื่อนทั้งหมด?')) return;
    const headers=await authHeaders();
    const res=await fetch('/api/line/broadcast',{method:'POST',headers,body:JSON.stringify(payload)});
    const json=await res.json().catch(()=>({}));
    setNotice(res.ok?`ส่งสำเร็จ ${json.sent||0} คน`:(json.error||'ส่งไม่สำเร็จ'));
    if(res.ok){ setMessage(''); setImageUrl(''); setImagePreviewUrl(''); setImageCaption(''); }
  }

  return <div className="growth-shell unified-module-view">
    <div className="workspace-pagebar growth-pagebar">
      <div className="workspace-pagebar-title"><span>MARKETING / CRM</span><strong>{titleByTab[tab]}</strong></div>
      <div className="growth-pagebar-actions">
        {(tab==='overview'||tab==='funnel'||tab==='audience') && <div className="marketing-period-switch" aria-label="ช่วงเวลารายงาน">
          {([7,30,90] as const).map((days)=><button key={days} className={periodDays===days?'active':''} onClick={()=>setPeriodDays(days)}>{days}D</button>)}
        </div>}
        <button className="workspace-refresh-button" onClick={refresh}><RefreshCw className={loading?'spin':''}/><span>รีเฟรช</span></button>
      </div>
    </div>

    <nav aria-label="เมนูการตลาด" style={{display:'flex',gap:8,flexWrap:'wrap',padding:'12px 20px',borderBottom:'1px solid #e6dccd'}}>{(Object.keys(titleByTab) as MarketingTab[]).map(key=><button key={key} type="button" aria-current={tab===key?'page':undefined} className={tab===key?'primary-button':'ghost-button'} onClick={()=>{if(onNavigateTab)onNavigateTab(MARKETING_TAB_PATHS[key]);else setTab(key)}}>{titleByTab[key]}</button>)}</nav>
    <div className="growth-layout growth-layout--single-nav">
      <main className="growth-main growth-main--single-nav">
        {notice && <div className="growth-notice">{notice}</div>}

        {tab==='overview' && <>
          <section className="growth-title"><span>MARKETING OVERVIEW</span><h1>เห็นตั้งแต่คนเข้าเว็บ<br/>จนถึงการปิดการขาย</h1><p>Website, LINE, Customer Tracking และเอกสารขายอยู่ใน Funnel เดียวกัน โดยทั้ง Meta/Facebook และ Google Analytics/Ads เตรียมจุดเชื่อมไว้แล้วและยังไม่ส่งข้อมูลออกจนกว่าจะใส่ค่าเชื่อมต่อ</p></section>
          <div className="growth-kpi-grid">
            <article><small>ONLINE NOW</small><strong>{realtime?.liveSessions ?? summary?.liveSessions ?? 0}</strong><span>กำลังอยู่บนเว็บไซต์ตอนนี้</span></article>
            <article><small>VISITORS · {periodDays}D</small><strong>{summary?.uniqueVisitors ?? 0}</strong><span>ผู้เข้าชมไม่ซ้ำ</span></article>
            <article><small>PACKAGE INTEREST</small><strong>{summary?.packageViewVisitors ?? 0}</strong><span>คนที่เปิดดูแพ็กเกจ</span></article>
            <article><small>LINE INTENT</small><strong>{summary?.lineClickVisitors ?? 0}</strong><span>คนที่กดไป LINE OA</span></article>
          </div>
          <section className="growth-funnel-card"><div className="growth-funnel-head"><div><span>FUNNEL</span><h2>Website → LINE → Sale</h2></div><small>{periodDays} DAYS + SALES DATABASE</small></div><div className="growth-funnel growth-funnel--tour">
            <FunnelStage value={summary?.uniqueVisitors??0} label="Visitors" />
            <i>→</i><FunnelStage value={summary?.packageViewVisitors??0} label="Package" />
            <i>→</i><FunnelStage value={summary?.lineClickVisitors??0} label="LINE Click" />
            <i>→</i><FunnelStage value={summary?.lineFriends??0} label="LINE Friend" />
            <i>→</i><FunnelStage value={sales.leads} label="Tracking" />
            <i>→</i><FunnelStage value={sales.quoteSent} label="Quotation" />
            <i>→</i><FunnelStage value={sales.confirmed} label="Confirmed" />
          </div></section>
          <div className="marketing-shortcuts">
            <article><Target/><div><small>NEXT STEP</small><strong>Funnel & Retargeting</strong><span>ดูจุดตกหล่นและกลุ่มเป้าหมายที่ตามต่อได้</span></div></article>
            <article><Target/><div><small>META READY</small><strong>Facebook Pixel</strong><span>{summary?.metaPixelConfigured?'เชื่อม Browser Pixel แล้ว':'เตรียมระบบไว้แล้ว · รอ Pixel ID'}</span></div></article>
            <article><Activity/><div><small>GOOGLE READY</small><strong>Analytics & Ads</strong><span>{summary?.googleTagConfigured?'Google Tag พร้อมทำงาน':'เตรียมระบบไว้แล้ว · รอ Google Tag / GA4 / Ads ID'}</span></div></article>
            <article><UserCheck/><div><small>KNOWN CUSTOMER</small><strong>{summary?.lineFriends??0} LINE Friends</strong><span>พร้อมต่อยอด Tag / Broadcast / CRM</span></div></article>
          </div>
        </>}

        {tab==='realtime' && <>
          <section className="growth-title realtime-title"><span>LIVE WEBSITE</span><h1>ตอนนี้มีคนอยู่บนเว็บ<br/>และกำลังดูอะไรอยู่</h1><p>เข้าเว็บแล้วส่งสถานะทันที · ปิดหน้าเว็บแล้วส่ง Offline ทันที · heartbeat ทุก {realtime?.heartbeatSeconds??6} วินาที และหลังบ้านอัปเดตทุก {realtime?.pollSeconds??2} วินาที โดยมี fallback ตัด session ที่เงียบเกินประมาณ {realtime?.liveWindowSeconds??18} วินาที</p></section>
          {summary && (!summary.trackingConfigured || !summary.trackingStorageReady) && <div className="tracking-health tracking-health--error">
            <Wifi/><div><strong>Realtime Tracking ยังไม่พร้อม</strong><span>{!summary.trackingConfigured ? 'ยังไม่พบค่า Supabase สำหรับ Server API ใน Vercel' : summary.trackingError?.code==='42P01' ? 'ยังไม่มีตาราง website_events — ให้รัน SQL V13.5.1 Realtime Repair' : summary.trackingError?.code==='42501' ? 'RLS ยังไม่อนุญาตให้ระบบอ่าน Realtime — ให้รัน SQL V13.5.1 Realtime Repair' : `Database: ${summary.trackingError?.code||'not ready'} ${summary.trackingError?.message||''}`}</span></div>
          </div>}
          {summary?.trackingStorageReady && <div className="tracking-health tracking-health--ok"><CheckCircle2/><span>Tracking พร้อม · {summary.trackingMode==='service_role'?'Service Role':'RLS fallback'} · หน้า /admin ไม่นับเป็นผู้เข้าชมเว็บไซต์</span></div>}
          <div className="realtime-hero-grid">
            <article className="realtime-online-card"><div className="live-pulse"><i/><Radio/></div><small>ONLINE NOW</small><strong>{realtime?.liveSessions??summary?.liveSessions??0}</strong><span>คนกำลังอยู่บนเว็บไซต์</span><p>FAST LIVE · เข้า/ออกอัปเดตประมาณ 0–2 วินาที</p></article>
            <article><Wifi/><div><small>TRACKING</small><strong>Heartbeat {realtime?.heartbeatSeconds??6}s</strong><span>มี Online / Offline signal แยกจาก Analytics โดยตรง</span></div></article>
            <article><MonitorSmartphone/><div><small>DEVICE</small><strong>Desktop / Mobile</strong><span>ดูได้ว่าผู้ชมกำลังเข้าจากอุปกรณ์แบบไหน</span></div></article>
            <article><Eye/><div><small>LIVE PAGE</small><strong>Page + Package</strong><span>เห็นหน้าที่กำลังดูและแพ็กเกจที่สนใจ</span></div></article>
          </div>
          <section className="realtime-table-card">
            <div className="realtime-table-head"><div><span>ACTIVE SESSIONS</span><h2>ผู้เข้าชมที่กำลังอยู่บนเว็บ</h2></div><small><i/> LIVE · AUTO REFRESH {realtime?.pollSeconds??2}s</small></div>
            {((realtime?.liveVisitors||summary?.liveVisitors||[]).length)>0 ? <div className="realtime-table">
              <div className="realtime-row realtime-row--head"><span>ผู้เข้าชม</span><span>หน้าที่กำลังดู</span><span>ที่มา</span><span>อุปกรณ์</span><span>ล่าสุด</span></div>
              {(realtime?.liveVisitors||summary?.liveVisitors||[]).map((visitor,index)=><LiveVisitorRow key={`${visitor.sessionId}-${index}`} visitor={visitor}/>) }
            </div> : <div className="realtime-empty"><Radio/><strong>ตอนนี้ยังไม่มี Active Session</strong><span>เมื่อมีคนเปิดหน้าเว็บไซต์ ระบบจะแสดงที่นี่ภายในไม่กี่วินาที</span></div>}
          </section>
        </>}

        {tab==='audience' && <>
          <section className="growth-title"><span>AUDIENCE & TAGS</span><h1>แบ่งกลุ่มคนจาก Website + LINE<br/>ไว้เล่นการตลาดต่อภายหลัง</h1><p>Audience ในหน้านี้เป็น First-party Audience ของ Bhutan Center ก่อน ยังไม่ส่งข้อมูลออกไป Meta หรือ Google Ads จนกว่าจะเชื่อมจริง คุณสามารถใช้ข้อมูลเว็บและ LINE มาช่วยบอกระดับความสนใจของลูกค้าได้</p></section>
          <div className="audience-source-grid">
            <article className="ready"><Globe2/><div><small>DATA SOURCE</small><strong>Website</strong><span>PageView · Package · Returning · LINE Click</span></div><b>พร้อม</b></article>
            <article className={audience?.sources.line?'ready':''}><Megaphone/><div><small>DATA SOURCE</small><strong>LINE OA</strong><span>Friend · Message · Tags · Website Match</span></div><b>{audience?.sources.line?'พร้อม':'รอข้อมูล'}</b></article>
            <article className="ready"><UsersRound/><div><small>DATA SOURCE</small><strong>Customer Tracking</strong><span>Quotation · Confirmed · Paid · Exclusion</span></div><b>พร้อม</b></article>
            <article className={integrations?.meta?.enabled?'ready':''}><Target/><div><small>DESTINATION</small><strong>Meta / Facebook</strong><span>{integrations?.meta?.enabled?'Pixel/CAPI เชื่อมแล้ว · พร้อมสร้าง Custom Audience':'เตรียมไว้ · ยังไม่ Sync Audience ออก'}</span></div><b>{integrations?.meta?.enabled?'พร้อม':'รอเชื่อม'}</b></article>
          </div>

          <section className="meta-audience-playbook">
            <div className="meta-audience-playbook-head">
              <div><span>META CUSTOM AUDIENCE PLAYBOOK</span><h2>Audience ที่แนะนำให้สร้างใน Meta</h2><p>ใช้ Event ที่ Bhutan Center ยิงอยู่แล้วจาก Pixel/CAPI แล้วสร้าง Audience ใน Meta Ads Manager เองตามสูตรด้านล่าง ช่วงวันเป็นค่าเริ่มต้นที่แนะนำและปรับได้ตามแคมเปญจริง</p></div>
              <div className={`meta-audience-connection ${integrations?.meta?.enabled&&integrations?.meta?.capiConfigured?'ready':''}`}><i/><div><small>META STATUS</small><strong>{integrations?.meta?.enabled&&integrations?.meta?.capiConfigured?'Pixel + CAPI พร้อม':'ยังเชื่อมไม่ครบ'}</strong><span>{metaPixelId?`Dataset ${metaPixelId}`:'รอ Pixel / Dataset ID'}</span></div></div>
            </div>

            <div className="meta-audience-steps">
              <div><b>1</b><span><strong>เปิด Meta Ads Manager</strong><small>ไปที่ All tools → Audiences</small></span></div>
              <div><b>2</b><span><strong>Create Audience</strong><small>เลือก Custom Audience → Website</small></span></div>
              <div><b>3</b><span><strong>เลือก Bhutan Center Dataset</strong><small>{metaPixelId||'1574103264254056'} แล้วเลือก Rule ตามสูตรด้านล่าง</small></span></div>
              <div><b>4</b><span><strong>ตั้ง Retention + ชื่อ</strong><small>Copy ชื่อ Audience จากหลังบ้านได้เลย</small></span></div>
              <div><b>5</b><span><strong>Create Audience</strong><small>รอ Meta Populate แล้วนำไป Include / Exclude ที่ Ad Set</small></span></div>
            </div>

            <div className="meta-audience-recipe-grid">
              {META_AUDIENCE_RECIPES.map(recipe=><article key={recipe.id} className={`meta-audience-recipe ${recipe.priority==='High Intent'?'hot':''} ${recipe.priority==='Phase 2'?'phase2':''}`}>
                <div className="meta-audience-recipe-top"><span>{recipe.priority}</span><b>{recipe.retention}</b></div>
                <h3>{recipe.name}</h3>
                <div className="meta-audience-recipe-source"><small>SOURCE</small><strong>{recipe.source}</strong></div>
                <div className="meta-audience-rule"><small>RULE ใน META</small><code>{recipe.rule}</code></div>
                <p><strong>ใช้สำหรับ:</strong> {recipe.use}</p>
                {recipe.exclude&&<p className="meta-audience-exclude"><strong>Exclude:</strong> {recipe.exclude}</p>}
                {recipe.note&&<p className="meta-audience-note-small">{recipe.note}</p>}
                <div className="meta-audience-recipe-actions"><button onClick={()=>void copyAudienceText(recipe.name,'ชื่อ Audience')}><Copy/>คัดลอกชื่อ</button><button onClick={()=>void copyAudienceText(`${recipe.name}\nSource: ${recipe.source}\nRetention: ${recipe.retention}\nRule: ${recipe.rule}\nUse: ${recipe.use}${recipe.exclude?`\nExclude: ${recipe.exclude}`:''}`,'สูตร Audience')}><Copy/>คัดลอกสูตร</button></div>
              </article>)}
            </div>

            <div className="meta-audience-campaign-recipes">
              <div className="retargeting-section-title"><div><span>CAMPAIGN RECIPES</span><h2>เอา Audience ไปใช้ยังไง</h2></div><small>STARTER SET</small></div>
              <div className="meta-audience-campaign-grid">
                <article><b>01</b><div><strong>Warm Retarget</strong><span>Include: Website Visitors 30D</span><small>Exclude: LINE Intent 14D เพื่อแยกคน Intent สูงไปอีกชุด</small></div></article>
                <article><b>02</b><div><strong>Package Retarget</strong><span>Include: Package Viewers 30D</span><small>ใช้ Creative แพ็กเกจ / รีวิว / High Season / ราคาเริ่มต้น</small></div></article>
                <article className="hot"><b>03</b><div><strong>High Intent</strong><span>Include: LINE Intent 14D</span><small>CTA ตรงไป LINE OA · ปรึกษาทริป · เช็กวันเดินทาง</small></div></article>
                <article><b>04</b><div><strong>Acquisition Exclusion</strong><span>Exclude: Leads / Confirmed-Paid</span><small>ลดการยิงโฆษณาหาลูกค้าใหม่ใส่คนที่เข้ากระบวนการแล้ว</small></div></article>
              </div>
            </div>

            <div className="meta-audience-warning"><Target/><div><strong>LINE Audience ใช้ยังไงกับ Meta</strong><span>LINE Friend / LINE Engaged ใช้ทำ Segmentation และ Broadcast ภายใน CRM ของเราได้ แต่ไม่ส่ง LINE userId เข้า Meta โดยตรง สำหรับ Meta ให้ใช้ Website Event เช่น LineAddFriendClick หรือ Phase 2 ใช้ Customer List จาก email/phone ที่มีสิทธิ์ใช้งานอย่างเหมาะสม</span></div></div>
          </section>

          <section className="audience-library">
            <div className="retargeting-section-title"><div><span>AUDIENCE LIBRARY</span><h2>กลุ่มที่ระบบสร้างให้จากพฤติกรรม</h2></div><small>{periodDays} DAYS</small></div>
            <div className="audience-preset-grid">
              {(audience?.audiences||[]).map((item)=><AudiencePresetCard key={item.id} item={item}/>) }
              <AudiencePresetCard item={{id:'tracking_no_quote',name:'Tracking · ยังไม่ Quote',count:sales.trackingNoQuote,source:'CRM',intent:'Hot',futureMeta:'Sales Follow-up',description:'มีข้อมูลลูกค้าแล้ว แต่ยังไม่ส่งใบเสนอราคา'}}/>
              <AudiencePresetCard item={{id:'quote_no_confirm',name:'Quote · ยังไม่ Confirm',count:sales.quoteNoConfirm,source:'CRM',intent:'Hot',futureMeta:'Retarget / Reminder',description:'ส่งใบเสนอราคาแล้ว แต่ยังไม่ยืนยัน'}}/>
              <AudiencePresetCard item={{id:'paid_exclusion',name:'Confirmed / Paid',count:sales.paid,source:'CRM',intent:'Exclude',futureMeta:'Exclude from acquisition',description:'ใช้เป็นกลุ่มตัดออกจากโฆษณาหาลูกค้าใหม่'}}/>
            </div>
          </section>
          <section className="tag-center-card">
            <div className="tag-center-head"><div><span>RETARGETING TAGS</span><h2>Tag ที่ระบบรู้จักแล้ว</h2></div><small>{audience?.tagStorageReady?'TAG STORAGE READY':'รัน SQL V13.5 เพื่อเก็บ Tag ถาวร'}</small></div>
            <div className="tag-cloud">{(audience?.tags||[]).length ? (audience?.tags||[]).map((item)=><span key={item.tag} className={`tag-chip tag-chip--${item.source}`}><Tags/><b>{item.tag}</b><em>{item.count}</em><small>{item.source}</small></span>) : <span className="tag-empty">Tag จะเริ่มเพิ่มเมื่อมีคนเข้าเว็บ ดูแพ็กเกจ กด LINE หรือมี LINE Interaction</span>}</div>
            <div className="tag-rule-grid"><article><strong>Website Visitor</strong><span>เข้าเว็บอย่างน้อย 1 ครั้ง</span></article><article><strong>Package Interest</strong><span>ดูหน้าแพ็กเกจ</span></article><article><strong>LINE Intent</strong><span>กด CTA ไป LINE</span></article><article><strong>LINE Friend</strong><span>เพิ่มเพื่อน OA</span></article><article><strong>LINE Engaged</strong><span>เคยส่งข้อความ</span></article><article><strong>Website ↔ LINE Matched</strong><span>จับคู่ Visitor กับ LINE ได้แล้ว</span></article></div>
          </section>
          <section className="audience-note"><Target/><div><strong>เรื่องสำคัญตอนเชื่อม Ads ภายหลัง</strong><span>{audience?.note||'LINE userId ใช้แบ่งกลุ่มใน CRM ของเราได้ ส่วน Meta/Google Retargeting จะใช้ Website tag และข้อมูลติดต่อที่ได้รับอนุญาตในการ Match Audience ไม่ส่ง LINE userId ไปเป็น advertising identifier โดยตรง'}</span></div></section>
        </>}

        {tab==='funnel' && <>
          <section className="growth-title"><span>FUNNEL & RETARGETING</span><h1>รู้ว่าใครหลุดตรงไหน<br/>แล้วตามกลับมาได้</h1><p>โครงนี้ออกแบบสำหรับการขายทัวร์ของ Bhutan Center โดยไม่บังคับซื้อบนเว็บ และใช้ LINE + Customer Tracking เป็นจุดเปลี่ยนจากผู้ชมเป็นลูกค้าที่รู้จักตัวตน</p></section>

          <section className="retargeting-funnel-panel">
            <div className="retargeting-panel-head"><div><span>CONVERSION JOURNEY</span><h2>Bhutan Tour Funnel</h2></div><div className="retargeting-legend"><i className="ready"/>First-party พร้อมเก็บ <i/>Meta / Google Ads รอเชื่อม</div></div>
            <div className="funnel-stage-grid">
              <FunnelDetail index="01" label="Visitors" value={summary?.uniqueVisitors??0} sub="เข้าเว็บไซต์" base={summary?.uniqueVisitors??0}/>
              <FunnelDetail index="02" label="Package View" value={summary?.packageViewVisitors??0} sub="เริ่มสนใจทริป" base={summary?.uniqueVisitors??0}/>
              <FunnelDetail index="03" label="LINE Click" value={summary?.lineClickVisitors??0} sub="Intent สูง" base={summary?.packageViewVisitors??0}/>
              <FunnelDetail index="04" label="LINE Friend" value={summary?.lineFriends??0} sub="รู้จัก LINE user" base={summary?.lineClickVisitors??0}/>
              <FunnelDetail index="05" label="Customer Tracking" value={sales.leads} sub="ทีมเริ่มติดตาม" base={Math.max(summary?.lineFriends??0,sales.leads)}/>
              <FunnelDetail index="06" label="Quotation" value={sales.quoteSent} sub="ส่งข้อเสนอแล้ว" base={sales.leads}/>
              <FunnelDetail index="07" label="Confirmed" value={sales.confirmed} sub="ลูกค้ายืนยัน" base={sales.quoteSent}/>
              <FunnelDetail index="08" label="Paid" value={sales.paid} sub="มีการรับชำระ" base={sales.confirmed}/>
            </div>
          </section>

          <section className="retargeting-section">
            <div className="retargeting-section-title"><div><span>RETARGETING CENTER</span><h2>กลุ่มที่ควรตามกลับมา</h2></div><small>เตรียม Audience Logic ไว้แล้ว · ยังไม่ Sync ไป Meta / Google Ads</small></div>
            <div className="retargeting-audience-grid">
              <AudienceCard tone="cold" icon={Globe2} label="Website Visitors" value={summary?.visitorsNoLineClick??0} desc="เข้าเว็บแล้ว แต่ยังไม่กด LINE" action="ยิง Content / Package Reminder" />
              <AudienceCard tone="warm" icon={MousePointerClick} label="Package Interest" value={summary?.packageVisitorsNoLineClick??0} desc="เปิดดูแพ็กเกจ แต่ยังไม่เข้า LINE" action="ยิงแพ็กเกจ / High Season" />
              <AudienceCard tone="hot" icon={Target} label="LINE Intent" value={summary?.lineClickVisitorsNoFriend??0} desc="กด LINE แล้ว แต่ยังจับคู่ Friend ไม่ได้" action="Retarget ด้วย Meta / Google Ads" />
              <AudienceCard tone="known" icon={UserCheck} label="LINE Friend · No CRM" value={summary?.lineFriendsWithoutTracking??0} desc="เป็นเพื่อนแล้ว แต่ยังไม่มี Customer Tracking" action="LINE Broadcast / Follow-up" />
              <AudienceCard tone="known" icon={UsersRound} label="Tracking · No Quote" value={sales.trackingNoQuote} desc="ทีมมีข้อมูลแล้ว แต่ยังไม่ส่งใบเสนอราคา" action="Sales Follow-up" />
              <AudienceCard tone="hot" icon={CircleDot} label="Quote · No Confirm" value={sales.quoteNoConfirm} desc="ส่งใบเสนอราคาแล้ว แต่ยังไม่ยืนยัน" action="Reminder / Offer / Deadline" />
            </div>
          </section>

          <section className="retargeting-ready-card">
            <div className="retargeting-ready-icon"><Target/></div>
            <div><span>FUTURE AD SYNC</span><h2>Audience พร้อมสำหรับผูก Retargeting ภายหลัง</h2><p>เมื่อเชื่อม Meta Pixel/CAPI หรือ Google Ads ในอนาคต เราจะใช้กลุ่ม First-party เหล่านี้เป็นฐานสร้าง Audience, Remarketing และ Exclusion เช่น ตัดลูกค้าที่ Confirmed/Paid ออกจากโฆษณาหาลูกค้าใหม่ได้</p></div>
            <b>READY</b>
          </section>
        </>}

        {tab==='meta' && <>
          <section className="growth-title"><span>FACEBOOK / META</span><h1>ตั้งค่า Meta Pixel<br/>จากหลังบ้านได้เลย</h1><p>กรอก Pixel ID และ Test Event Code ได้จากหลังบ้านโดยตรง ไม่ต้องกลับไปแก้ Vercel ทุกครั้ง ค่าใหม่จะถูกใช้กับหน้า Public โดยอัตโนมัติหลังบันทึก</p></section>

          <div className="meta-status-grid">
            <MetaStatusCard icon={MousePointerClick} label="Browser Pixel" ready={Boolean(summary?.metaPixelConfigured)} detail={summary?.metaPixelConfigured?`เชื่อมแล้ว · ${summary?.metaPixelIdMasked||'Pixel ID'}`:'กรอก Pixel ID ด้านล่างเพื่อเปิดใช้งาน'} />
            <MetaStatusCard icon={Server} label="Conversions API" ready={Boolean(integrations?.meta?.capiConfigured || summary?.metaCapiConfigured)} detail={(integrations?.meta?.capiConfigured || summary?.metaCapiConfigured)?`Token พร้อม · ${integrations?.meta?.accessTokenMasked||'Server secret'}`:'วาง CAPI Access Token ด้านล่างแล้วบันทึก'} />
            <MetaStatusCard icon={Activity} label="Test Events" ready={Boolean(integrations?.meta?.lastTestOk)} detail={integrations?.meta?.lastTestOk?`ผ่านแล้ว · ${integrations?.meta?.lastTestEventsReceived||1} event`:(integrations?.meta?.testEventConfigured?'Code พร้อม · กดส่ง Test Event':'วาง Code จาก Meta Events Manager')} />
            <MetaStatusCard icon={Target} label="Retargeting Logic" ready detail="First-party Funnel พร้อมใช้งานในหลังบ้าน" />
          </div>

          <section className="meta-event-panel">
            <div className="meta-event-head"><div><span>EVENT MAPPING</span><h2>เหตุการณ์ที่ระบบเตรียมไว้</h2></div><small>Browser + CRM / Server-ready</small></div>
            <div className="meta-event-table">
              <MetaEvent source="page_view" meta="PageView" trigger="เปิดหน้าเว็บไซต์" state="ready" />
              <MetaEvent source="package_view" meta="ViewContent" trigger="ดูหน้าแพ็กเกจ" state="ready" />
              <MetaEvent source="line_click" meta="LineAddFriendClick" trigger="กด CTA ไป LINE OA" state="ready" />
              <MetaEvent source="lead_submit" meta="Lead" trigger="ส่งแบบฟอร์มให้ติดต่อกลับ" state="ready" />
              <MetaEvent source="quotation_sent" meta="QuoteSent" trigger="Customer Tracking ส่ง Quotation" state="reserved" />
              <MetaEvent source="payment_received" meta="Purchase" trigger="รับชำระเงินจริง" state="reserved" />
            </div>
          </section>

          <section className="marketing-config-card">
            <div className="marketing-config-head"><div><span>META CONNECTION</span><h2>Facebook Pixel Settings</h2><p>บันทึกจากหลังบ้านได้ทันที ค่าในหน้านี้จะมีลำดับความสำคัญเหนือ Environment Variable เดิม</p></div><b className={(integrations?.storageReady&&integrations?.meta?.secretStorageReady)?'ready':'waiting'}>{(integrations?.storageReady&&integrations?.meta?.secretStorageReady)?'DATABASE READY':'RUN SQL V13.9'}</b></div>
            <div className="marketing-config-grid">
              <label><span>Facebook Pixel ID</span><input value={metaPixelId} onChange={e=>setMetaPixelId(e.target.value.replace(/\D/g,''))} inputMode="numeric" placeholder="เช่น 1574103264254056"/><small>Pixel / Dataset ID ที่ใช้กับเว็บไซต์ Bhutan Center</small></label>
              <label><span>Conversions API Access Token</span><input type="password" value={metaAccessToken} onChange={e=>setMetaAccessToken(e.target.value)} autoComplete="new-password" placeholder={integrations?.meta?.capiConfigured?`บันทึกแล้ว ${integrations?.meta?.accessTokenMasked||''} · เว้นว่างเพื่อใช้ Token เดิม`:'วาง Token ที่ขึ้นต้นด้วย EAA…'}/><small>เก็บแบบเข้ารหัสฝั่ง Server เท่านั้น · หลัง Save จะไม่ส่ง Token กลับมาที่ Browser</small></label>
              <label><span>Test Event Code</span><input value={metaTestEventCode} onChange={e=>setMetaTestEventCode(e.target.value)} placeholder="เช่น TEST12345"/><small>Meta Events Manager → Test Events → คัดลอก Test Event Code</small></label>
              <label className="marketing-toggle-row"><input type="checkbox" checked={metaEnabled} onChange={e=>setMetaEnabled(e.target.checked)}/><span><strong>เปิดใช้งาน Browser Pixel + CAPI</strong><small>เมื่อเปิด ระบบจะยิง Browser Pixel และ Server Event คู่กัน พร้อม Event ID สำหรับ Deduplication</small></span></label>
            </div>
            <div className="marketing-config-actions marketing-config-actions--meta"><div><small>Pixel Source: {integrations?.meta?.source==='back_office'?'Back Office':integrations?.meta?.source==='environment'?'Vercel Environment':'ยังไม่ได้ตั้งค่า'} · Token: {integrations?.meta?.tokenSource==='back_office'?'Encrypted Back Office':integrations?.meta?.tokenSource==='environment'?'Vercel Environment':'ยังไม่มี'}</small><span>Pixel ID {metaPixelId||'—'} · CAPI {integrations?.meta?.capiConfigured?'พร้อม':'ยังไม่พร้อม'} · Test Code {metaTestEventCode?'พร้อม':'ยังไม่มี'}</span></div><div className="marketing-config-buttons"><button className="secondary" onClick={sendMetaTestEvent} disabled={currentUser.role!=='admin'||metaTesting||!metaPixelId||!metaTestEventCode}><Send/>{metaTesting?'กำลังส่ง…':'ส่ง Test Event'}</button><button onClick={()=>void saveMetaSettings()} disabled={currentUser.role!=='admin'}><Save/>บันทึก Meta / CAPI</button></div></div>
            {(metaTestResult || integrations?.meta?.lastTestAt) && <div className={`meta-test-result ${(metaTestResult?.ok ?? integrations?.meta?.lastTestOk)?'success':'error'}`}><div><Activity/><strong>{(metaTestResult?.ok ?? integrations?.meta?.lastTestOk)?'Meta รับ Test Event แล้ว':'Test Event ล่าสุดยังไม่ผ่าน'}</strong></div><span>{metaTestResult?.message || integrations?.meta?.lastTestMessage || '—'}</span><small>{(metaTestResult?.fbtraceId)?`fbtrace_id: ${metaTestResult.fbtraceId}`:(integrations?.meta?.lastTestAt?`ล่าสุด ${new Date(integrations.meta.lastTestAt).toLocaleString('th-TH')}`:'')}</small>{metaTestResult?.diagnostics && <small>Graph {metaTestResult.diagnostics.graphVersion||'—'} · Dataset {metaTestResult.diagnostics.datasetId||'—'} · Test {metaTestResult.diagnostics.testEventCodeUsed||'—'} · IP {metaTestResult.diagnostics.clientIpDetected?`OK ${metaTestResult.diagnostics.clientIpMasked||''}`:'MISSING'} · UA {metaTestResult.diagnostics.userAgentDetected?'OK':'MISSING'}</small>}</div>}
            {currentUser.role!=='admin' && <div className="marketing-config-note">เฉพาะ Administrator เท่านั้นที่เปลี่ยน Tracking Settings ได้</div>}
          </section>

          <section className="meta-connect-card">
            <div><span>LIVE SERVER EVENTS</span><h2>Browser Pixel + Conversions API ทำงานคู่กัน</h2><p>เมื่อ Pixel, Token และสวิตช์เปิดพร้อม ระบบจะส่ง PageView, ViewContent, LineAddFriendClick และ Lead จากฝั่ง Server ด้วย พร้อมใช้ Event ID เดียวกับ Browser Pixel เพื่อให้ Meta Deduplicate แทนการนับซ้ำ ส่วน Test Event Code ใช้เฉพาะปุ่มทดสอบและไม่ถูกส่งกับ Production Event</p></div>
            <div className="meta-env-list"><code>Pixel: {integrations?.meta?.pixelIdMasked||metaPixelId||'—'}</code><code>CAPI: {integrations?.meta?.capiConfigured?'CONNECTED':'WAITING'}</code><code>Last Test: {integrations?.meta?.lastTestOk?'PASSED':integrations?.meta?.lastTestAt?'FAILED':'NOT TESTED'}</code></div>
          </section>
        </>}

        {tab==='google' && <>
          <section className="growth-title"><span>GOOGLE MEASUREMENT</span><h1>Google Tag + GA4 + Google Ads<br/>พร้อมรอเชื่อมบัญชีเดิม</h1><p>รองรับการวัดพฤติกรรมเว็บไซต์, Conversion จาก LINE/แบบฟอร์ม และ Remarketing สำหรับ Google Ads โดยตอนนี้ยังไม่โหลด Google tag ถ้ายังไม่ได้ใส่ ID ใน Vercel</p></section>

          <div className="meta-status-grid">
            <MetaStatusCard icon={Activity} label="Google Tag" ready={Boolean(summary?.googleTagConfigured)} detail={summary?.googleTagConfigured?`พร้อมแล้ว · ${summary?.googleTagIdMasked||summary?.ga4IdMasked||summary?.googleAdsIdMasked||'Tag configured'}`:'รอ NEXT_PUBLIC_GOOGLE_TAG_ID หรือ Destination ID'} />
            <MetaStatusCard icon={Globe2} label="Google Analytics 4" ready={Boolean(summary?.ga4Configured)} detail={summary?.ga4Configured?`GA4 พร้อม · ${summary?.ga4IdMasked||summary?.googleTagIdMasked||'G-...'}`:'Optional · รอ NEXT_PUBLIC_GA4_MEASUREMENT_ID'} />
            <MetaStatusCard icon={Target} label="Google Ads" ready={Boolean(summary?.googleAdsConfigured)} detail={summary?.googleAdsConfigured?`Ads tag พร้อม · ${summary?.googleAdsIdMasked||summary?.googleTagIdMasked||'AW-...'}`:'รอ NEXT_PUBLIC_GOOGLE_ADS_ID'} />
            <MetaStatusCard icon={MousePointerClick} label="Ads Traffic" ready detail={`${summary?.googleAdsVisitors??0} visitor(s) มี Google Ads click ID / paid Google attribution ในช่วงนี้`} />
          </div>

          <section className="meta-event-panel">
            <div className="meta-event-head"><div><span>EVENT MAPPING</span><h2>Google Analytics + Ads Conversion</h2></div><small>Browser-ready · Remarketing-ready</small></div>
            <div className="meta-event-table">
              <MetaEvent source="page_view" meta="page_view" trigger="เปิดหน้าเว็บไซต์ · ใช้สร้าง Website Remarketing" state="ready" />
              <MetaEvent source="package_view" meta="view_item" trigger="ดูแพ็กเกจ · เก็บความสนใจแพ็กเกจ" state="ready" />
              <MetaEvent source="line_click" meta="line_click / Ads conversion" trigger="กด CTA ไป LINE OA" state={summary?.googleAdsLineConversionConfigured?'ready':'reserved'} />
              <MetaEvent source="lead_submit" meta="generate_lead / Ads conversion" trigger="ส่งแบบฟอร์มให้ติดต่อกลับ" state={summary?.googleAdsLeadConversionConfigured?'ready':'reserved'} />
              <MetaEvent source="quotation_sent" meta="Offline Conversion" trigger="Customer Tracking ส่ง Quotation · เตรียมไว้ Phase ต่อไป" state="reserved" />
              <MetaEvent source="payment_received" meta="Purchase / Offline Conversion" trigger="รับชำระเงินจริง · เตรียมไว้ Phase ต่อไป" state="reserved" />
            </div>
          </section>

          <section className="retargeting-section">
            <div className="retargeting-section-title"><div><span>GOOGLE ADS REMARKETING</span><h2>รองรับคนเข้าเว็บแล้วกลับไปเจอโฆษณาเรา</h2></div><small>รอเชื่อม AW-... / Google tag</small></div>
            <div className="retargeting-audience-grid">
              <AudienceCard tone="cold" icon={Globe2} label="All Website Visitors" value={summary?.uniqueVisitors??0} desc="คนที่เคยเข้า Bhutan Center" action="Google Ads Website Audience" />
              <AudienceCard tone="warm" icon={MousePointerClick} label="Package Viewers" value={summary?.packageViewVisitors??0} desc="คนที่เคยเปิดดูแพ็กเกจ" action="Remarketing Package / High Season" />
              <AudienceCard tone="hot" icon={Target} label="LINE Intent" value={summary?.lineClickVisitors??0} desc="คนที่กด LINE จากเว็บไซต์" action="High-intent Remarketing" />
            </div>
          </section>

          <section className="meta-connect-card">
            <div><span>CONNECT LATER</span><h2>นำ Google Ads / Analytics เดิมมาเชื่อมภายหลังได้</h2><p>แนะนำให้ใช้ Google tag เป็นฐานเดียวแล้วเชื่อม GA4 และ Google Ads เป็น destinations เพื่อลด tag ซ้ำ ระบบรองรับ Google click IDs เช่น GCLID, GBRAID และ WBRAID ใน Website Events ไว้แล้ว เพื่อใช้ Attribution และต่อยอด Offline Conversion ในอนาคต</p></div>
            <div className="meta-env-list"><code>NEXT_PUBLIC_GOOGLE_TAG_ID</code><code>NEXT_PUBLIC_GA4_MEASUREMENT_ID</code><code>NEXT_PUBLIC_GOOGLE_ADS_ID</code><code>NEXT_PUBLIC_GOOGLE_ADS_LINE_CONVERSION_LABEL</code><code>NEXT_PUBLIC_GOOGLE_ADS_LEAD_CONVERSION_LABEL</code></div>
          </section>
        </>}

        {tab==='website' && <>
          <section className="growth-title"><span>PUBLIC WEBSITE</span><h1>ราคาแสดงบนเว็บไซต์<br/>แยกจากสูตรขายอย่างชัดเจน</h1><p>ค่า Auto จะคำนวณจาก Pricing จริงสำหรับ Retail · 2 ท่าน · 3 ดาว ส่วน Override เป็นเพียง “ราคาแสดงเพื่อการตลาด” และจะไม่เปลี่ยนสูตรคำนวณ, Quotation หรือ Invoice</p></section>
          <div className="website-price-list">{prices.map((row)=><WebsitePriceRow key={row.id} row={row} onSave={savePrice}/>)}</div>
          <a className="growth-open-site" href="/" target="_blank" rel="noreferrer"><Globe2/>เปิดเว็บไซต์ Public <span>↗</span></a>
        </>}

        {tab==='line' && <>
          <section className="growth-title"><span>LINE OA</span><h1>ช่องทางหลัก<br/>สำหรับปิดการขาย</h1><p>Website จะพาลูกค้าเข้า LINE พร้อมเก็บ Line Click ใน Funnel และ Webhook จะเก็บ LINE userId เมื่อมี Follow / Message</p></section>
          <div className="line-status-grid"><article className={summary?.lineConfigured?'ready':''}><i>{summary?.lineConfigured?<CheckCircle2/>:<Settings2/>}</i><div><strong>Messaging API</strong><span>{summary?.lineConfigured?'พร้อมใช้งาน':'รอตั้งค่า Channel Token / Secret'}</span></div></article><article className={summary?.lineBasicIdConfigured?'ready':''}><i>{summary?.lineBasicIdConfigured?<CheckCircle2/>:<Globe2/>}</i><div><strong>LINE OA Link</strong><span>{summary?.lineBasicIdConfigured?'ปุ่มหน้าเว็บพร้อมส่งเข้า LINE':'รอตั้งค่า LINE OA URL'}</span></div></article></div>
          <section className="marketing-config-card marketing-config-card--compact">
            <div className="marketing-config-head"><div><span>PUBLIC LINE CTA</span><h2>ลิงก์เพิ่มเพื่อน LINE OA</h2><p>ใช้เป็นปลายทางหลักของปุ่ม LINE บนเว็บไซต์ และแก้ไขได้จากหลังบ้าน</p></div><b className="ready">BHUTAN CENTER</b></div>
            <div className="marketing-config-grid marketing-config-grid--line"><label><span>LINE OA Add Friend URL</span><input value={lineOaUrl} onChange={e=>setLineOaUrl(e.target.value)} placeholder="https://lin.ee/qQQMmYIt"/><small>ค่าปัจจุบันที่ตั้งไว้: https://lin.ee/qQQMmYIt</small></label></div>
            <div className="marketing-config-actions"><div><small>{integrations?.line?.source==='back_office'?'บันทึกจาก Back Office':integrations?.line?.source==='environment'?'อ่านจาก Vercel':'ใช้ Default ของ Bhutan Center'}</small></div><button onClick={saveLineSettings} disabled={currentUser.role!=='admin'}><Save/>บันทึกลิงก์ LINE</button></div>
          </section>

          <section className="line-broadcast-studio">
            <div className="line-broadcast-studio__head">
              <div><span>BROADCAST STUDIO</span><h2>ส่งข้อความ · รูปภาพ · การ์ด Flex + CTA</h2><p>รองรับ 3 รูปแบบหลักสำหรับบรอดแคสต์จากหลังบ้าน โดยรูปภาพต้องเป็นลิงก์สาธารณะ (https://...) เพื่อให้ LINE ดึงไปแสดงได้</p></div>
              <div className="line-broadcast-studio__meta"><strong>{summary?.lineFriends ?? 0}</strong><small>เพื่อน LINE ที่พร้อมรับข้อความ</small></div>
            </div>
            <div className="line-broadcast-mode">
              {[{id:'text',label:'ข้อความ'},{id:'image',label:'รูปภาพ'},{id:'card',label:'การ์ด / Flex + CTA'}].map((option)=><button key={option.id} className={lineMode===option.id?'active':''} onClick={()=>setLineMode(option.id as 'text'|'image'|'card')}>{option.label}</button>)}
            </div>
            <div className="line-broadcast-body">
              <div className="line-broadcast-form">
                <label><span>ชื่อ Broadcast</span><input value={broadcastName} onChange={e=>setBroadcastName(e.target.value)} placeholder="เช่น โปรเที่ยวภูฏานเดือนนี้"/></label>
                {lineMode==='text' && <label><span>ข้อความ</span><textarea value={message} onChange={e=>setMessage(e.target.value)} placeholder="พิมพ์ข้อความ Broadcast ที่ต้องการส่ง..." rows={8}/><small>เหมาะกับการประกาศข่าว, โปรโมชัน, หรือชวนคุยต่อใน LINE</small></label>}
                {lineMode==='image' && <>
                  <label><span>Image URL</span><input value={imageUrl} onChange={e=>setImageUrl(e.target.value)} placeholder="https://.../image.jpg"/><small>ใช้ลิงก์รูปแบบสาธารณะเท่านั้น</small></label>
                  <label><span>Preview URL (ถ้ามี)</span><input value={imagePreviewUrl} onChange={e=>setImagePreviewUrl(e.target.value)} placeholder="https://.../preview.jpg"/><small>ถ้าเว้นว่าง ระบบจะใช้ URL เดียวกับรูปหลัก</small></label>
                  <label><span>ข้อความแนบใต้รูป (ไม่บังคับ)</span><textarea value={imageCaption} onChange={e=>setImageCaption(e.target.value)} placeholder="เช่น เปิดรับจองทริปส่วนตัว ทักหาเราได้เลย" rows={5}/></label>
                </>}
                {lineMode==='card' && <>
                  <label><span>หัวข้อการ์ด</span><input value={cardTitle} onChange={e=>setCardTitle(e.target.value)} placeholder="เช่น Private Journey to Bhutan"/></label>
                  <label><span>รายละเอียด</span><textarea value={cardBody} onChange={e=>setCardBody(e.target.value)} placeholder="อธิบายจุดขายแบบสั้น กระชับ อ่านง่าย" rows={6}/></label>
                  <label><span>Hero Image URL (ไม่บังคับ)</span><input value={cardImageUrl} onChange={e=>setCardImageUrl(e.target.value)} placeholder="https://.../cover.jpg"/></label>
                  <div className="line-broadcast-form-grid2">
                    <label><span>ปุ่ม CTA</span><input value={cardButtonLabel} onChange={e=>setCardButtonLabel(e.target.value)} placeholder="คุยใน LINE"/></label>
                    <label><span>CTA URL</span><input value={cardButtonUrl} onChange={e=>setCardButtonUrl(e.target.value)} placeholder="https://lin.ee/qQQMmYIt"/></label>
                  </div>
                  <label><span>Alt Text</span><input value={cardAltText} onChange={e=>setCardAltText(e.target.value)} placeholder="ข้อความอธิบายเวลา LINE แสดงแบบข้อความแทนการ์ด"/></label>
                </>}
              </div>
              <div className="line-broadcast-preview">
                <div className="line-broadcast-preview__label">ตัวอย่างก่อนส่ง</div>
                <LineBroadcastPreview mode={lineMode} text={message} imageUrl={imageUrl} imageCaption={imageCaption} cardTitle={cardTitle} cardBody={cardBody} cardImageUrl={cardImageUrl} cardButtonLabel={cardButtonLabel}/>
                <ul className="line-broadcast-tips"><li>ข้อความยาวเกินไปควรแบ่งเป็นหลายส่วนเพื่อให้อ่านง่าย</li><li>การ์ด Flex เหมาะกับโปรโมชัน แพ็กเกจ และปุ่ม CTA ชัดเจน</li><li>ถ้าส่งรูปภาพ ต้องใช้ URL ที่เปิดสาธารณะได้จริง</li></ul>
              </div>
            </div>
            <div className="line-broadcast-actions"><small>{summary?.lineConfigured ? 'พร้อมส่งผ่าน Messaging API' : 'ยังส่งไม่ได้จนกว่าจะตั้งค่า LINE Channel Access Token / Secret ให้ครบ'}</small><button onClick={broadcast} disabled={!summary?.lineConfigured || !broadcastReady}><Send/>ส่ง Broadcast</button></div>
          </section>
        </>}

        {tab==='seo' && <>
          <section className="growth-title"><span>SEO MIGRATION</span><h1>SEO เดิม<br/>ไม่ถูกทิ้ง</h1><p>Public Website ยังเป็น Next.js และเก็บ Legacy URL / Sitemap / Robots / Metadata จาก V8.7 ไว้ เพื่อย้ายจาก Wix แบบลดความเสี่ยงต่อ Ranking</p></section>
          <div className="seo-check-grid"><article><strong>Legacy Wix URLs</strong><span>Preserved via rewrites</span></article><article><strong>Sitemap.xml</strong><span>Auto generated</span></article><article><strong>robots.txt</strong><span>/admin และ API ถูกกันออก</span></article><article><strong>Package Metadata</strong><span>Dynamic from public package data</span></article></div>
        </>}
      </main>
    </div>
  </div>;
}

function FunnelStage({value,label}:{value:number;label:string}){
  return <div><strong>{value}</strong><span>{label}</span></div>;
}

function FunnelDetail({index,label,value,sub,base}:{index:string;label:string;value:number;sub:string;base:number}){
  const conversion=base>0?Math.min(100,Math.round((value/base)*100)):0;
  return <article><div className="funnel-detail-top"><small>{index}</small><b>{conversion}%</b></div><strong>{value}</strong><h3>{label}</h3><span>{sub}</span><div className="funnel-detail-track"><i style={{width:`${conversion}%`}}/></div></article>;
}

function AudienceCard({tone,icon:Icon,label,value,desc,action}:{tone:'cold'|'warm'|'hot'|'known';icon:React.ComponentType<any>;label:string;value:number;desc:string;action:string}){
  return <article className={`retargeting-audience retargeting-audience--${tone}`}><div className="retargeting-audience-top"><i><Icon/></i><b>{value}</b></div><strong>{label}</strong><p>{desc}</p><span>{action}</span><small>FIRST-PARTY AUDIENCE</small></article>;
}

function MetaStatusCard({icon:Icon,label,ready,detail}:{icon:React.ComponentType<any>;label:string;ready:boolean;detail:string}){
  return <article className={ready?'ready':''}><i><Icon/></i><div><small>{ready?'CONNECTED / READY':'WAITING'}</small><strong>{label}</strong><span>{detail}</span></div><b>{ready?'พร้อม':'รอเชื่อม'}</b></article>;
}

function MetaEvent({source,meta,trigger,state}:{source:string;meta:string;trigger:string;state:'ready'|'reserved'}){
  return <div className="meta-event-row"><code>{source}</code><span>→</span><strong>{meta}</strong><p>{trigger}</p><b className={state}>{state==='ready'?'พร้อม':'เตรียมไว้'}</b></div>;
}

function LiveVisitorRow({visitor}:{visitor:LiveVisitor}){
  const page=visitor.packageSlug ? `แพ็กเกจ: ${visitor.packageSlug}` : visitor.pagePath || '/';
  const ago=visitor.lastSeenSeconds<=5?'เมื่อสักครู่':`${visitor.lastSeenSeconds} วิ.`;
  return <div className="realtime-row"><span><i className="live-dot"/><strong>{visitor.visitorId||'Anonymous'}</strong><small>{visitor.sessionId||'Session'}</small></span><span><strong>{page}</strong><small>{visitor.pagePath}</small></span><span><strong>{visitor.source||'Direct'}</strong><small>{visitor.campaign||'—'}</small></span><span><strong>{visitor.device}</strong><small>{visitor.eventName==='heartbeat'?'Active':'Interacting'}</small></span><span><strong>{ago}</strong><small>Live</small></span></div>;
}

function AudiencePresetCard({item}:{item:AudiencePreset}){
  const tone=item.intent.toLowerCase().replace(/\s+/g,'-');
  return <article className={`audience-preset audience-preset--${tone}`}><div className="audience-preset-top"><small>{item.source}</small><b>{item.intent}</b></div><strong>{item.count}</strong><h3>{item.name}</h3><p>{item.description}</p><span>อนาคต: {item.futureMeta}</span></article>;
}

function LineBroadcastPreview({ mode, text, imageUrl, imageCaption, cardTitle, cardBody, cardImageUrl, cardButtonLabel }:{ mode:'text'|'image'|'card'; text:string; imageUrl:string; imageCaption:string; cardTitle:string; cardBody:string; cardImageUrl:string; cardButtonLabel:string; }){
  if(mode==='text') return <div className="line-preview-bubble"><p>{text.trim() || 'ข้อความ Broadcast จะขึ้นตรงนี้'}</p></div>;
  if(mode==='image') return <div className="line-preview-card"><div className="line-preview-image">{imageUrl.trim()?<img src={imageUrl.trim()} alt="LINE preview"/>:<span>IMAGE PREVIEW</span>}</div><div className="line-preview-copy"><strong>รูปภาพ Broadcast</strong><p>{imageCaption.trim() || 'ข้อความแนบใต้รูปจะขึ้นตรงนี้'}</p></div></div>;
  return <div className="line-preview-card"><div className="line-preview-image">{cardImageUrl.trim()?<img src={cardImageUrl.trim()} alt="Flex preview"/>:<span>FLEX HERO IMAGE</span>}</div><div className="line-preview-copy"><strong>{cardTitle.trim() || 'หัวข้อการ์ด'}</strong><p>{cardBody.trim() || 'รายละเอียดการ์ดจะขึ้นตรงนี้'}</p><button type="button">{cardButtonLabel.trim() || 'CTA Button'}</button></div></div>;
}

function WebsitePriceRow({row,onSave}:{row:PriceRow;onSave:(row:PriceRow,price:string,visible:boolean)=>void}){
  const [price,setPrice]=useState(row.override?.price_override_thb?.toString()||'');
  const [visible,setVisible]=useState(row.override?.visible!==false);
  useEffect(()=>{setPrice(row.override?.price_override_thb?.toString()||'');setVisible(row.override?.visible!==false)},[row.override?.price_override_thb,row.override?.visible]);
  return <article><div><small>{row.nights+1} DAYS / {row.nights} NIGHTS</small><strong>{row.name}</strong><span>เว้นราคา Override ว่าง = ใช้ราคาที่คำนวณจาก Pricing</span></div><label><span>ราคาแสดงหน้าเว็บ</span><input type="number" min="0" step="500" value={price} onChange={e=>setPrice(e.target.value)} placeholder="Auto"/></label><label className="website-visible"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/><span>แสดงบนเว็บไซต์</span></label><button onClick={()=>onSave(row,price,visible)}><Save/>บันทึก</button></article>;
}
