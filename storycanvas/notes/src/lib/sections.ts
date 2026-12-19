export const sections = ['home','notes','books','activities'] as const;
export type Section = typeof sections[number];
export const titles = { home:'Home', notes:'Notes', books:'Books', activities:'Activities' };
export type Split = Record<Section,number>;
export interface Row { day:string; user_id:string; app:Section|'legacy'; seconds:number }
export interface Day extends Split { people:Map<string,Split> }
export const blank = ():Split => ({ home:0, notes:0, books:0, activities:0 });
export const total = (s:Split) => sections.reduce((sum,key)=>sum+s[key],0);

// The old Home + Books bucket stays intact in storage. Fold it into Books
// before counting people, since one account can have both rows on launch day.
const sectionOf = (app:Row['app']):Section => app === 'legacy' ? 'books' : app;

export function groupSections(rows:Row[], include:(id:string)=>boolean) {
  const days = new Map<string,Day>();
  for (const row of rows) {
    const section = sectionOf(row.app);
    if (!include(row.user_id) || !sections.includes(section)) continue;
    const day = days.get(row.day) ?? {...blank(),people:new Map<string,Split>()};
    const user = day.people.get(row.user_id) ?? blank();
    user[section] += row.seconds;
    day[section] += row.seconds;
    day.people.set(row.user_id,user);
    days.set(row.day,day);
  }
  return days;
}

// Zero-second opens count as visits. Distinct accounts across sections count once overall.
export function sectionReach(rows:Row[], first:string, last:string, include:(id:string)=>boolean) {
  const accounts = new Map<string,Set<Section>>();
  const todayUsers = new Map<Section,Set<string>>();
  const counts = blank(), seconds = blank(), today = blank();
  let hasLegacy = false;
  for (const r of rows) {
    const section = sectionOf(r.app);
    if (r.day < first || r.day > last || !include(r.user_id) || !sections.includes(section)) continue;
    if (r.app === 'legacy') hasLegacy = true;
    const used = accounts.get(r.user_id) ?? new Set<Section>();
    if (!used.has(section)) counts[section]++;
    used.add(section);
    accounts.set(r.user_id,used);
    seconds[section] += r.seconds;
    if (r.day === last) {
      const users = todayUsers.get(section) ?? new Set<string>();
      users.add(r.user_id);
      todayUsers.set(section, users);
      today[section] = users.size;
    }
  }
  const multiple = [...accounts.values()].filter(s=>s.size>=2).length;
  return {counts,seconds,today,multiple,hasLegacy};
}
