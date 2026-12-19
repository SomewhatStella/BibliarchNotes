export const sections = ['home','notes','books','activities','legacy'] as const;
export type Section = typeof sections[number];
export const titles = { home:'Home', notes:'Notes', books:'Books', activities:'Activities', legacy:'Earlier Home + Books' };
export type Split = Record<Section,number>;
export interface Row { day:string; user_id:string; app:Section; seconds:number }
export interface Day extends Split { people:Map<string,Split> }
export const blank = ():Split => ({ home:0, notes:0, books:0, activities:0, legacy:0 });
export const total = (s:Split) => sections.reduce((sum,key)=>sum+s[key],0);

export function groupSections(rows:Row[], include:(id:string)=>boolean) {
  const days = new Map<string,Day>();
  for (const row of rows) {
    if (!include(row.user_id) || !sections.includes(row.app)) continue;
    const day = days.get(row.day) ?? {...blank(),people:new Map<string,Split>()};
    const user = day.people.get(row.user_id) ?? blank();
    user[row.app] += row.seconds;
    day[row.app] += row.seconds;
    day.people.set(row.user_id,user);
    days.set(row.day,day);
  }
  return days;
}

// Zero-second opens count as visits. Distinct accounts across sections count once overall.
export function sectionReach(rows:Row[], first:string, last:string, include:(id:string)=>boolean) {
  const accounts = new Map<string,Set<Section>>();
  const counts = blank(), seconds = blank(), today = blank();
  for (const r of rows) {
    if(r.day<first || r.day>last || !include(r.user_id) || !sections.includes(r.app))continue;
    const used = accounts.get(r.user_id) ?? new Set<Section>();
    if(!used.has(r.app)) counts[r.app]++;
    used.add(r.app);
    accounts.set(r.user_id,used);
    seconds[r.app]+=r.seconds;
    if(r.day===last)today[r.app]++;
  }
  const multiple = [...accounts.values()].filter(s=>s.size-Number(s.has('legacy'))>=2).length;
  return {counts,seconds,today,multiple};
}
