'use client';
import { withAlpha } from '@/lib/utils';
import { useMemo, useEffect, useState } from 'react';
import Link from 'next/link';
import { DollarSign, Target, Activity, BarChart2, TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight, Sparkles, ChevronRight, AlertCircle, CheckCircle2, Zap, Plus, LineChart, Inbox, BarChart3 } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { listSetups, listTradesBySetup, seedDemo, ensureTradeIdsUnique } from '@/lib/journal/storage';
import { derive } from '@/lib/journal/types';
import type { Trade } from '@/lib/journal/types';

const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const PERIODS = ['1D','1W','1M','3M','ALL'];
const AI_TIPS = [
  { col:'rgb(var(--positive-400))', text:'Win rate peaks on Thursdays — consider prioritising that session.' },
  { col:'rgb(var(--warning-400))', text:'3 consecutive losses on BANKNIFTY. Review your SL discipline.' },
  { col:'rgb(var(--brand-400))', text:'FVG setups carry a 68% win rate — your strongest edge.' },
];

function pct(n:number){ return n>=0?`+${n.toFixed(2)}`:`${n.toFixed(2)}`; }

function computeAll(trades:Trade[]){
  const closed=trades.filter(t=>t.exitPrice!=null);
  const open=trades.filter(t=>t.exitPrice==null);
  const pnls=closed.map(t=>derive(t).pnl??0);
  const wins=pnls.filter(p=>p>0); const losses=pnls.filter(p=>p<0);
  const totalPnl=pnls.reduce((a,b)=>a+b,0);
  const realised=totalPnl;
  const winRate=closed.length?wins.length/closed.length*100:0;
  const grossProfit=wins.reduce((a,b)=>a+b,0);
  const grossLoss=Math.abs(losses.reduce((a,b)=>a+b,0));
  const pf=grossLoss>0?grossProfit/grossLoss:grossProfit>0?99:0;
  const avgWin=wins.length?grossProfit/wins.length:0;
  const avgLoss=losses.length?grossLoss/losses.length:0;
  // day of week perf
  const dayMap:Record<number,{sum:number,n:number}>={}; 
  closed.forEach(t=>{const d=new Date(t.entryAt).getDay();const adj=(d+6)%7;if(!dayMap[adj])dayMap[adj]={sum:0,n:0};dayMap[adj].sum+=derive(t).pnl??0;dayMap[adj].n++;});
  // long vs short
  const longs=closed.filter(t=>t.side==='Buy'); const shorts=closed.filter(t=>t.side==='Sell');
  const longPnl=longs.map(t=>derive(t).pnl??0).reduce((a,b)=>a+b,0);
  const shortPnl=shorts.map(t=>derive(t).pnl??0).reduce((a,b)=>a+b,0);
  const longWR=longs.length?longs.filter(t=>(derive(t).pnl??0)>0).length/longs.length*100:0;
  const shortWR=shorts.length?shorts.filter(t=>(derive(t).pnl??0)>0).length/shorts.length*100:0;
  // top symbols
  const symMap:Record<string,{sum:number,n:number}>={}; 
  closed.forEach(t=>{if(!symMap[t.instrument])symMap[t.instrument]={sum:0,n:0};symMap[t.instrument].sum+=derive(t).pnl??0;symMap[t.instrument].n++;});
  const topSyms=Object.entries(symMap).sort((a,b)=>b[1].sum-a[1].sum).slice(0,5);
  return {closed:closed.length,open:open.length,totalPnl,realised,winRate,pf,avgWin,avgLoss,wins:wins.length,losses:losses.length,dayMap,longs,shorts,longPnl,shortPnl,longWR,shortWR,topSyms};
}

function buildCurve(trades:Trade[],period:string){
  const sorted=[...trades].filter(t=>t.exitPrice!=null).sort((a,b)=>new Date(a.entryAt).getTime()-new Date(b.entryAt).getTime());
  const now=Date.now();
  const cutoff:Record<string,number>={'1D':864e5,'1W':7*864e5,'1M':30*864e5,'3M':90*864e5,'ALL':Infinity};
  const filtered=sorted.filter(t=>now-new Date(t.entryAt).getTime()<=cutoff[period]);
  let eq=0;
  return filtered.map((t,i)=>{eq+=derive(t).pnl??0;return{name:new Date(t.entryAt).toLocaleDateString('en-IN',{month:'short',day:'numeric'}),equity:parseFloat(eq.toFixed(2))};});
}

function buildCalendar(trades:Trade[]){
  const map:Record<string,number>={};
  trades.filter(t=>t.exitPrice!=null).forEach(t=>{const k=t.entryAt.slice(0,10);map[k]=(map[k]??0)+(derive(t).pnl??0);});
  return map;
}

const Tip=({active,payload,label}:any)=>{
  if(!active||!payload?.length)return null;
  const v=payload[0]?.value;
  return(<div className="glass-card p-2.5 text-xs" style={{border:'1px solid rgb(var(--brand-500) / 0.3)'}}>
    <div className="text-muted-foreground mb-1">{label}</div>
    <div className="font-bold" style={{color:v>=0?'rgb(var(--positive-400))':'rgb(var(--negative-400))'}}>{pct(v)}</div>
  </div>);
};

export default function DashboardPage(){
  const [trades,setTrades]=useState<Trade[]>([]);
  const [period,setPeriod]=useState('ALL');
  const [mounted,setMounted]=useState(false);

  useEffect(()=>{seedDemo();ensureTradeIdsUnique();const s=listSetups();setTrades(s.flatMap(x=>listTradesBySetup(x.id)));setMounted(true);},[]);

  const s=useMemo(()=>computeAll(trades),[trades]);
  const curve=useMemo(()=>buildCurve(trades,period),[trades,period]);
  const calMap=useMemo(()=>buildCalendar(trades),[trades]);
  const recent=useMemo(()=>[...trades].filter(t=>t.exitPrice!=null).sort((a,b)=>new Date(b.entryAt).getTime()-new Date(a.entryAt).getTime()).slice(0,5),[trades]);
  const openTrades=useMemo(()=>trades.filter(t=>t.exitPrice==null),[trades]);
  const setupNames=useMemo(()=>{const ss=listSetups();return(id:string)=>ss.find(x=>x.id===id)?.name??'—';},[trades]);

  const now=new Date();
  const yr=now.getFullYear(),mo=now.getMonth();
  const firstDay=new Date(yr,mo,1).getDay();
  const daysInMonth=new Date(yr,mo+1,0).getDate();
  const calStart=(firstDay+6)%7;
  const calCells=Array.from({length:calStart+daysInMonth},(_,i)=>i<calStart?null:i-calStart+1);

  if(!mounted)return(<div className="mx-auto w-full max-w-[1600px] px-3 py-4 sm:px-6 sm:py-6 space-y-5 animate-fadeIn">{[...Array(3)].map((_,i)=><div key={i} className="h-28 skeleton rounded-xl"/>)}</div>);

  const KPIS=[
    {label:'Total P&L',val:pct(s.totalPnl),sub:`${s.closed} trades`,icon:DollarSign,col:'rgb(var(--brand-400))',up:s.totalPnl>=0},
    {label:'Unrealized P&L',val:`+$0.00`,sub:`${s.open} open positions`,icon:Activity,col:'rgb(var(--warning-400))',up:true},
    {label:'Realized P&L',val:pct(s.realised),sub:`${s.closed} closed trades`,icon:Target,col:'rgb(var(--positive-400))',up:s.realised>=0},
    {label:'Win Rate',val:`${s.winRate.toFixed(1)}%`,sub:`${s.wins}W · ${s.losses}L`,icon:BarChart2,col:'rgb(var(--brand-400))',up:s.winRate>=50},
  ];

  return(
    <div className="mx-auto w-full max-w-[1600px] px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5 animate-fadeIn">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold">Dashboard</h1>
          <p className="text-xs text-muted-foreground">{now.toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p>
        </div>
        <Link href="/journal" className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-sm font-bold text-primary-foreground" style={{background: 'rgb(var(--primary))', color: 'rgb(var(--primary-foreground))',boxShadow:'none'}}>
          <Plus className="w-4 h-4"/> New Trade
        </Link>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        {KPIS.map(k=>(
          <div key={k.label} className="kpi-card p-3 sm:p-4 animate-fadeUp">
            <div className="flex items-center justify-between mb-2 sm:mb-3">
              <div className="text-[11px] sm:text-[11px] font-semibold text-muted-foreground leading-tight">{k.label}</div>
              <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-xl flex items-center justify-center flex-shrink-0" style={{background:`${withAlpha(k.col, 0.08)}`,border:`1px solid ${withAlpha(k.col, 0.15)}`}}>
                <k.icon className="w-3 h-3 sm:w-3.5 sm:h-3.5" style={{color:k.col}}/>
              </div>
            </div>
            <div className="text-lg sm:text-xl font-bold tabular-nums mb-0.5" style={{color:k.up?'rgb(var(--positive-400))':'rgb(var(--negative-400))'}}>{k.val}</div>
            <div className="text-[11px] sm:text-[11px] text-muted-foreground">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Performance Chart + Open Positions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 glass-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <div className="text-[11px] text-muted-foreground flex items-center gap-1.5"><span className="w-3 h-3 text-brand-400">↗</span>PERFORMANCE</div>
              <div className={`text-2xl font-bold tabular-nums mt-0.5 ${s.totalPnl>=0?'profit':'loss'}`}>{pct(s.totalPnl)}</div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl" style={{background:'rgb(var(--foreground) / 0.04)',border:'1px solid rgb(var(--foreground) / 0.06)'}}>
              {PERIODS.map(p=>(
                <button key={p} onClick={()=>setPeriod(p)} className="px-2.5 py-1 rounded-lg text-xs font-medium transition-all"
                  style={period===p?{background: 'rgb(var(--primary))', color: 'rgb(var(--primary-foreground))'}:{color:'rgb(var(--muted-foreground))'}}>
                  {p}
                </button>
              ))}
            </div>
          </div>
          {curve.length===0?(
            <div className="h-48 flex flex-col items-center justify-center text-muted-foreground">
              <LineChart className="mb-2 h-8 w-8 text-neutral-500" aria-hidden />
              <div className="text-sm">No trades taken</div>
              <div className="text-xs mt-1 opacity-60">Complete trades to see performance</div>
            </div>
          ):(
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={curve} margin={{top:4,right:4,left:-24,bottom:0}}>
                  <defs>
                    <linearGradient id="dashGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--brand-400))" stopOpacity={0.4}/>
                      <stop offset="100%" stopColor="rgb(var(--brand-400))" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--foreground) / 0.04)"/>
                  <XAxis dataKey="name" tick={{fontSize:11,fill:'rgb(var(--neutral-500))'}} axisLine={false} tickLine={false}/>
                  <YAxis tick={{fontSize:11,fill:'rgb(var(--neutral-500))'}} axisLine={false} tickLine={false}/>
                  <Tooltip content={<Tip/>}/>
                  <ReferenceLine y={0} stroke="rgb(var(--foreground) / 0.1)"/>
                  <Area type="monotone" dataKey="equity" stroke="rgb(var(--brand-400))" strokeWidth={2} fill="url(#dashGrad)" dot={false} activeDot={{r:4,fill:'rgb(var(--brand-400))',stroke:'rgb(var(--background))',strokeWidth:2}}/>
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Open Positions */}
        <div className="glass-card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Open Positions</h2>
            <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold" style={{background:'rgb(var(--warning-400) / 0.12)',color:'rgb(var(--warning-400))'}}>{s.open} open</span>
          </div>
          {openTrades.length===0?(
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
              <Inbox className="mb-2 h-7 w-7 text-neutral-500" aria-hidden />
              <div className="text-xs text-muted-foreground">No open positions</div>
            </div>
          ):(
            <div className="space-y-2 flex-1 overflow-y-auto">
              {openTrades.map(t=>(
                <div key={t.id} className="rounded-xl p-3 flex items-center justify-between" style={{background:'rgb(var(--foreground) / 0.03)',border:'1px solid rgb(var(--foreground) / 0.05)'}}>
                  <div>
                    <div className="text-sm font-bold">{t.instrument}</div>
                    <div className="text-[11px] text-muted-foreground">Entry: {t.entryPrice}</div>
                  </div>
                  <span className={t.side==='Buy'?'profit-badge':'loss-badge'}>{t.side}</span>
                </div>
              ))}
            </div>
          )}
          <Link href="/journal" className="mt-3 flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-medium text-brand-400 transition-colors" style={{background:'rgb(var(--brand-500) / 0.07)',border:'1px solid rgb(var(--brand-500) / 0.15)'}}>
            View Journal <ChevronRight className="w-3.5 h-3.5"/>
          </Link>
        </div>
      </div>

      {/* Long vs Short + Day Performance + Top Symbols */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Long vs Short */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-4">Long vs Short</h2>
          {[
            {label:'Long',icon:TrendingUp,col:'rgb(var(--positive-400))',trades:s.longs.length,pnl:s.longPnl,wr:s.longWR},
            {label:'Short',icon:TrendingDown,col:'rgb(var(--negative-400))',trades:s.shorts.length,pnl:s.shortPnl,wr:s.shortWR},
          ].map(r=>(
            <div key={r.label} className="mb-3 rounded-xl p-3" style={{background:'rgb(var(--foreground) / 0.03)',border:'1px solid rgb(var(--foreground) / 0.05)'}}>
              <div className="flex items-center gap-2 mb-2">
                <r.icon className="w-3.5 h-3.5" style={{color:r.col}}/>
                <span className="text-xs font-semibold" style={{color:r.col}}>{r.label}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div><div className="text-[11px] text-muted-foreground">Trades</div><div className="text-sm font-bold">{r.trades}</div></div>
                <div><div className="text-[11px] text-muted-foreground">P&L</div><div className={`text-sm font-bold tabular-nums ${r.pnl>=0?'profit':'loss'}`}>{pct(r.pnl)}</div></div>
                <div><div className="text-[11px] text-muted-foreground">Win %</div><div className="text-sm font-bold">{r.wr.toFixed(0)}%</div></div>
              </div>
            </div>
          ))}
        </div>

        {/* Day of Week Performance */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-4">Day Performance</h2>
          <div className="space-y-2">
            {DAYS.map((d,i)=>{
              const dp=s.dayMap[i];
              const val=dp?dp.sum:0;
              const isPos=val>0;
              const maxVal=Math.max(...Object.values(s.dayMap).map(x=>Math.abs(x.sum)),1);
              const barW=dp?Math.abs(dp.sum)/maxVal*100:0;
              return(
                <div key={d} className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground w-7">{d}</span>
                  <div className="flex-1 h-4 rounded-md overflow-hidden" style={{background:'rgb(var(--foreground) / 0.04)'}}>
                    {dp&&<div className="h-full rounded-md transition-all" style={{width:`${barW}%`,background:isPos?'rgb(var(--positive-400))':'rgb(var(--negative-400))'}}/>}
                  </div>
                  <span className={`text-[11px] font-semibold tabular-nums w-16 text-right ${dp?(isPos?'profit':'loss'):'text-muted-foreground'}`}>
                    {dp?pct(val):'—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Symbols */}
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-4">Top Symbols</h2>
          {s.topSyms.length===0?(
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <BarChart3 className="mb-2 h-7 w-7 text-neutral-500" aria-hidden />
              <div className="text-xs">No symbol data yet</div>
            </div>
          ):(
            <div className="space-y-2">
              {s.topSyms.map(([sym,v],i)=>{
                const isPos=v.sum>=0;
                return(
                  <div key={sym} className="flex items-center justify-between rounded-xl px-3 py-2" style={{background:'rgb(var(--foreground) / 0.03)',border:'1px solid rgb(var(--foreground) / 0.04)'}}>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground w-4">#{i+1}</span>
                      <span className="text-xs font-semibold">{sym}</span>
                      <span className="text-[11px] text-muted-foreground">{v.n}t</span>
                    </div>
                    <span className={`text-xs font-bold tabular-nums ${isPos?'profit':'loss'}`}>{pct(v.sum)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Trading Calendar */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold">Trading Calendar</h2>
            <p className="text-[11px] text-muted-foreground">Daily P&L heatmap</p>
          </div>
          <span className="text-xs font-semibold text-muted-foreground">
            {now.toLocaleDateString('en-IN',{month:'long',year:'numeric'})}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1 mb-1">
          {['M','T','W','T','F','S','S'].map((d,i)=>(
            <div key={i} className="text-[11px] text-center text-muted-foreground py-1 font-medium">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {calCells.map((day,i)=>{
            if(!day) return <div key={i}/>;
            const key=`${yr}-${String(mo+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
            const val=calMap[key];
            const today=day===now.getDate();
            const hasData=val!=null;
            const isPos=hasData&&val>=0;
            return(
              <div key={i} className="aspect-square rounded-lg flex flex-col items-center justify-center cursor-default"
                style={{
                  // Tint follows the theme's own gain/loss colours; figures use the primary text colour so
                  // they stay readable on the strongest tint in both themes (today is marked by its border).
                  background:hasData?`rgb(var(--${isPos?'positive':'negative'}-500) / ${Math.min(Math.abs(val)/100,1)*0.4+0.08})`:'rgb(var(--foreground) / 0.03)',
                  border:today?'1px solid rgb(var(--brand-400))':'1px solid rgb(var(--foreground) / 0.04)',
                  minHeight:36,
                }}>
                <span className={`text-[11px] font-medium ${hasData?'text-foreground':today?'text-brand-400':'text-muted-foreground'}`}>{day}</span>
                {hasData&&<span className="text-[11px] font-bold tabular-nums text-foreground">{isPos?'+':''}{val.toFixed(0)}</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* AI Insight + Recent Trades */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{background:'rgb(var(--brand-600))'}}>
              <Sparkles className="w-3.5 h-3.5 text-white"/>
            </div>
            <div>
              <div className="text-sm font-semibold">AI Insights</div>
              <div className="text-[11px] text-muted-foreground">Based on journal</div>
            </div>
          </div>
          <div className="space-y-2">
            {AI_TIPS.map((t,i)=>(
              <div key={i} className="flex items-start gap-2.5 p-3 rounded-xl" style={{background:'rgb(var(--foreground) / 0.03)',border:'1px solid rgb(var(--foreground) / 0.04)'}}>
                <div className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0" style={{background:t.col}}/>
                <p className="text-xs leading-relaxed text-muted-foreground">{t.text}</p>
              </div>
            ))}
          </div>
          <Link href="/ai-copilot" className="mt-3 flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-medium text-brand-400" style={{background:'rgb(var(--brand-500) / 0.07)',border:'1px solid rgb(var(--brand-500) / 0.15)'}}>
            Full Analysis <ChevronRight className="w-3.5 h-3.5"/>
          </Link>
        </div>

        <div className="lg:col-span-2 glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Recent Trades</h2>
            <Link href="/journal" className="text-xs text-brand-400 flex items-center gap-1 hover:text-brand-300">View All <ChevronRight className="w-3.5 h-3.5"/></Link>
          </div>
          {recent.length===0?(
            <div className="py-10 flex flex-col items-center justify-center text-muted-foreground">
              <div className="text-3xl mb-2 opacity-20">📋</div>
              <div className="text-sm">No trades yet</div>
              <Link href="/journal" className="mt-2 text-xs text-brand-400 hover:underline">Add your first trade →</Link>
            </div>
          ):(
            <>
            {/* Phones: one compact card per trade instead of a sideways-scrolling table */}
            <ul className="divide-y divide-foreground/5 md:hidden">
              {recent.map((t,i)=>{const m=derive(t);const p=m.pnl;return(
                <li key={t.id||i} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{t.instrument}</span>
                      <span className={t.side==='Buy'?'profit-badge':'loss-badge'}>{t.side}</span>
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {new Date(t.entryAt).toLocaleDateString('en-IN',{day:'2-digit',month:'short'})} · {setupNames(t.setupId)}
                    </div>
                    <div className="text-[11px] tabular-nums text-muted-foreground">{t.entryPrice} → {t.exitPrice??'—'}</div>
                  </div>
                  <div className={`shrink-0 text-sm font-bold tabular-nums ${p==null?'text-muted-foreground':p>=0?'profit':'loss'}`}>
                    {p==null?'Open':`${p>=0?'+':''}${p.toFixed(2)}`}
                  </div>
                </li>
              );})}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-foreground/5">
                    {['Date','Instrument','Side','Setup','Entry','Exit','P&L'].map(h=>(
                      <th key={h} className="text-left py-2 px-2 text-muted-foreground font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recent.map((t,i)=>{const m=derive(t);const p=m.pnl;return(
                    <tr key={t.id||i} className="trade-row border-b border-foreground/[0.03]">
                      <td className="py-2.5 px-2 tabular-nums text-muted-foreground">{new Date(t.entryAt).toLocaleDateString('en-IN',{day:'2-digit',month:'short'})}</td>
                      <td className="py-2.5 px-2 font-semibold">{t.instrument}</td>
                      <td className="py-2.5 px-2"><span className={t.side==='Buy'?'profit-badge':'loss-badge'}>{t.side}</span></td>
                      <td className="py-2.5 px-2 text-muted-foreground">{setupNames(t.setupId)}</td>
                      <td className="py-2.5 px-2 tabular-nums">{t.entryPrice}</td>
                      <td className="py-2.5 px-2 tabular-nums">{t.exitPrice??'—'}</td>
                      <td className={`py-2.5 px-2 font-bold tabular-nums ${p==null?'text-muted-foreground':p>=0?'profit':'loss'}`}>
                        {p==null?'Open':`${p>=0?'+':''}${p.toFixed(2)}`}
                      </td>
                    </tr>
                  );})}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
