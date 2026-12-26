// The figures and sign-up chart above the user list.
import { isSupabaseConfigured } from '../../config.js';
import { getOnlineUserIds } from '../../services/presence.js';
import { MONTH_NAMES } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';

export function adminSummaryHtml(list){
  const total = list.length;
  const banned = list.filter(u=>u.banned).length;
  const unconfirmed = list.filter(u=> u.email_confirmed_at === false || u.email_confirmed_at === null).length;
  const totalEntries = list.reduce((n,u)=> n + (Number(u.entryCount)||0), 0);
  const onlineIds = new Set(getOnlineUserIds());
  const onlineCount = list.filter(u=>onlineIds.has(u.id)).length;
  const now = new Date();
  const weekAgo = new Date(now); weekAgo.setDate(weekAgo.getDate()-7);
  const monthAgo = new Date(now); monthAgo.setMonth(monthAgo.getMonth()-1);
  const newWeek = list.filter(u=> u.created_at && new Date(u.created_at) >= weekAgo).length;
  const newMonth = list.filter(u=> u.created_at && new Date(u.created_at) >= monthAgo).length;
  const avgEntries = total ? Math.round(totalEntries / total) : 0;
  const mostActive = list.slice().sort((a,b)=>(b.entryCount||0)-(a.entryCount||0))[0];
  return `
    <div class="stat-box"><div class="lbl">Total accounts</div><div class="val">${total}</div></div>
    <div class="stat-box income"><div class="lbl">Online now</div><div class="val">${onlineCount}${isSupabaseConfigured ? '' : '<br><span class="val-note">needs cloud sync</span>'}</div></div>
    <div class="stat-box"><div class="lbl">Active accounts</div><div class="val">${total - banned}</div></div>
    <div class="stat-box expense"><div class="lbl">Banned</div><div class="val">${banned}</div></div>
    <div class="stat-box"><div class="lbl">Unconfirmed email</div><div class="val">${unconfirmed}</div></div>
    <div class="stat-box income"><div class="lbl">New this week</div><div class="val">${newWeek}</div></div>
    <div class="stat-box income"><div class="lbl">New this month</div><div class="val">${newMonth}</div></div>
    <div class="stat-box"><div class="lbl">Total entries (all users)</div><div class="val">${totalEntries}</div></div>
    <div class="stat-box"><div class="lbl">Avg entries / user</div><div class="val">${avgEntries}</div></div>
    <div class="stat-box"><div class="lbl">Most active user</div><div class="val">${mostActive && mostActive.entryCount ? '<span class="val-id" translate="no">' + escapeHtml(mostActive.email||mostActive.id) + '</span><br><span class="val-note">'+(Number(mostActive.entryCount)||0)+' entries</span>' : '—'}</div></div>
  `;
}

export function adminGrowthChartHtml(list){
  const now = new Date();
  const months = [];
  for(let i=5;i>=0;i--){ months.push(new Date(now.getFullYear(), now.getMonth()-i, 1)); }
  const counts = months.map(d=> list.filter(u=>{
    if(!u.created_at) return false;
    const c = new Date(u.created_at);
    return c.getFullYear() === d.getFullYear() && c.getMonth() === d.getMonth();
  }).length);
  const max = Math.max(1, ...counts);
  return `
    <div class="bars bars--px">
      ${months.map((d,i)=>{
        const h = Math.max(2, Math.round((counts[i]/max)*80));
        return `
          <div class="bar-col">
            <div class="bar-pair"><span class="adm-bv">${counts[i]||''}</span><div class="bar inc" style="height:${h}px;" title="${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}: ${counts[i]} new"></div></div>
            <div class="bl">${MONTH_NAMES[d.getMonth()].slice(0,3)}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
