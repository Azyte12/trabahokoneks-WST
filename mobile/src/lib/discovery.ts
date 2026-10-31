import type { Worker } from './types.ts';

export type Sort = 'ranking' | 'price' | 'name';

export function matchingWorkers(workers: Worker[], search: string, category: string, sort: Sort, savedOnly: boolean, saved: number[]): Worker[] {
  const query = search.trim().toLocaleLowerCase();
  return workers.filter(worker => {
    const skills = worker.skills.map(skill => skill.category_name);
    return (category === 'All trades' || skills.includes(category))
      && (!query || [worker.full_name, worker.bio || '', ...skills].join(' ').toLocaleLowerCase().includes(query))
      && (!savedOnly || saved.includes(worker.worker_id));
  }).sort((a, b) => {
    if (sort === 'price') return Number(a.base_rate) - Number(b.base_rate) || a.full_name.localeCompare(b.full_name);
    if (sort === 'name') return a.full_name.localeCompare(b.full_name);
    return Number(b.ranking_score || 0) - Number(a.ranking_score || 0) || a.full_name.localeCompare(b.full_name);
  });
}

export function isBookable(worker: Worker): boolean { return worker.verification_status === 'Verified' && worker.is_available; }
export function initials(name: string): string { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase(); }
export function pesos(value: number | string): string { return '₱' + Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
