import { Pool } from 'pg';
import { esc } from '../ui/layout';
import { listBlocks, listGaDays, type TimeBlock } from '../admin/settings';

type Slot = { title: string; room: string | null; organizer: string; assigned: boolean };

async function mySlots(pool: Pool, userId: number): Promise<Map<string, Slot>> {
  const { rows } = await pool.query(
    `SELECT eb.ga_day_id AS day, eb.block_id AS block, a.title, r.name AS room, u.first_name || ' ' || u.last_name AS organizer, e.assigned
     FROM enrollment_blocks eb JOIN enrollments e ON e.id = eb.enrollment_id
     JOIN activities a ON a.id = e.activity_id JOIN users u ON u.id = a.organizer_id LEFT JOIN rooms r ON r.id = a.room_id
     WHERE eb.user_id = $1 AND e.school_year_id = (SELECT id FROM school_years WHERE is_current)`,
    [userId],
  );
  return new Map(rows.map((r) => [`${r.day}:${r.block}`, r]));
}

// La giornata come una tavola: i blocchi uno accanto all'altro, le pause tratteggiate come una sezione.
function dayStrip(blocks: TimeBlock[], dayId: number, slots: Map<string, Slot>, compact = false): string {
  return `<div class="giornata">${blocks
    .map((b) => {
      if (b.kind === 'pausa') return `<div class="pausa" title="${esc(b.name)} ${b.start}–${b.end}"><span>${esc(b.name)}</span></div>`;
      const s = slots.get(`${dayId}:${b.id}`);
      const head = `<p class="ora">${esc(b.name)} <span>${b.start}–${b.end}</span></p>`;
      return s
        ? `<div class="blocco">${head}<p><strong>${esc(s.title)}</strong>${s.assigned ? ' <em>(assegnata a caso)</em>' : ''}</p>${
            compact ? '' : `<p class="dati">Aula ${s.room ? esc(s.room) : 'da definire'}<br>${esc(s.organizer)}</p>`
          }</div>`
        : `<div class="blocco vuoto">${head}<p><a href="/attivita?block=${b.id}">Scegli un'attività</a></p></div>`;
    })
    .join('')}</div>`;
}

// Tavola della giornata per la Home (solo il primo giorno GA).
export async function homeDay(pool: Pool, userId: number): Promise<string> {
  const [blocks, days, slots] = await Promise.all([listBlocks(pool), listGaDays(pool), mySlots(pool, userId)]);
  return dayStrip(blocks, days[0]?.id ?? 0, slots, true);
}

// Programma dell'utente nell'anno corrente: una tavola per ogni giorno GA.
export async function programPage(pool: Pool, userId: number): Promise<string> {
  const [blocks, days, slots] = await Promise.all([listBlocks(pool), listGaDays(pool), mySlots(pool, userId)]);
  const shown = days.length ? days : [{ id: 0, day: null }];
  return `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Il mio programma</title></head><body>
<h1>Il mio programma</h1>
${shown
    .map((d) => `<h2>${d.day ? d.day.split('-').reverse().join('.') : 'Giorno da definire'}</h2>${dayStrip(blocks, d.id, slots)}`)
    .join('')}
<p class="noprint"><button onclick="window.print()">Stampa il programma</button></p>
</body></html>`;
}
