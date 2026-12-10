// Avvio locale per provare il sito senza Docker: Postgres incorporato (dati in .dev-db/),
// migrazioni, un account di prova per ogni ruolo, poi il server su http://localhost:3000.
// Uso: npm run dev:local   (le mail non partono: i codici vengono stampati qui nel terminale)
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

const PORT_DB = 5433;
const DIR = path.join(__dirname, '..', '.dev-db');
const PASSWORD = 'Password&1'; // ponytail: solo prova in locale, mai in produzione

const ACCOUNTS: [string, string, string, string | null, string][] = [
  // login, nome, cognome, classe, ruolo
  ['admin@samtrevano.ch', 'Responsabile', 'Sito', null, 'resp_sito'],
  ['resp.ga@demo.ch', 'Responsabile', 'GA', null, 'resp_ga'],
  ['resp.tornei@demo.ch', 'Responsabile', 'Tornei', null, 'resp_tornei'],
  ['docente@demo.ch', 'Docente', 'Prova', null, 'docente'],
  ['relatore@demo.ch', 'Relatore', 'Esterno', null, 'relatore'],
  ['allievo@demo.ch', 'Allievo', 'Uno', 'I4BD', 'allievo'],
  ['allievo2@demo.ch', 'Allievo', 'Due', 'D2DIC', 'allievo'],
  ['arbitro@demo.ch', 'Arbitro', 'Prova', null, 'docente'], // arbitro e organizzatore torneo si assegnano per torneo
  ['org.torneo@demo.ch', 'Organizzatore', 'Torneo', 'I2AA', 'allievo'],
];

async function main() {
  const pg = new EmbeddedPostgres({ databaseDir: DIR, user: 'portale', password: 'portale', port: PORT_DB, persistent: true });
  const fresh = !existsSync(path.join(DIR, 'PG_VERSION'));
  if (fresh) await pg.initialise();
  // se Postgres è rimasto acceso da un avvio precedente, lo si riusa
  await pg.start().catch((e) => { if (fresh) throw e; console.log('Postgres già acceso: lo riuso.'); });
  if (fresh) await pg.createDatabase('portale');

  process.env.DATABASE_URL = `postgresql://portale:portale@localhost:${PORT_DB}/portale`;
  process.env.NODE_ENV = 'development';
  process.env.SITE_URL ||= 'http://localhost:3000';

  // le mail non partono: si stampano nel terminale (codici di registrazione e recupero)
  const { setTransport } = require('../src/mail/transport');
  setTransport({ async send(m) { console.log(`\n[MAIL a ${m.to}] ${m.subject}\n${m.text}\n`); } });

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const { runMigrations } = require('../src/db/migrate');
  const { seed } = require('../src/db/seed');
  const { hashSecret } = require('../src/auth/password');
  await runMigrations(pool);
  await seed(pool);
  const hash = await hashSecret(PASSWORD);
  for (const [login, first, last, cls, role] of ACCOUNTS) {
    const { rows } = await pool.query(
      `INSERT INTO users (login_id, first_name, last_name, class_name, password_hash) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (lower(login_id)) DO UPDATE SET password_hash = EXCLUDED.password_hash RETURNING id`,
      [login, first, last, cls, hash],
    );
    await pool.query('INSERT INTO user_roles (user_id, role_code) VALUES ($1,$2) ON CONFLICT DO NOTHING', [rows[0].id, role]);
  }
  // giorno GA approvato
  await pool.query(
    `INSERT INTO ga_days (school_year_id, day)
     SELECT id, DATE '2027-04-21' FROM school_years WHERE is_current
       AND NOT EXISTS (SELECT 1 FROM ga_days g WHERE g.school_year_id = school_years.id AND g.day = DATE '2027-04-21')`,
  );
  // attività di esempio (solo se non ce n'è nessuna), con un po' di iscritti finti per vedere i posti
  const { rows: has } = await pool.query('SELECT 1 FROM activities LIMIT 1');
  if (!has.length) {
    const year = (await pool.query('SELECT id FROM school_years WHERE is_current')).rows[0].id;
    const day = (await pool.query("SELECT id FROM ga_days WHERE school_year_id = $1 AND day = DATE '2027-04-21'", [year])).rows[0].id;
    const blocks: number[] = (await pool.query("SELECT id FROM time_blocks WHERE kind = 'blocco' ORDER BY position")).rows.map((r) => r.id);
    const org = (await pool.query("SELECT id FROM users WHERE login_id = 'docente@demo.ch'")).rows[0].id;
    const demo: [string, string, string, number, number, number][] = [
      // titolo, descrizione, aula, blocco (1-4), posti, iscritti finti
      ['Unihockey', 'Partite a squadre miste in palestra: bastoni e porte ci sono già.', 'Palestra doppia', 1, 20, 13],
      ['Rocket League', 'Torneo a squadre da tre giocatori, con il tabellone proiettato.', '423', 1, 24, 24],
      ['Attività sul ritmo', 'Percussioni con oggetti di tutti i giorni, nessuna esperienza richiesta.', '222', 2, 20, 17],
      ["Lezione sull'animazione", 'Dal disegno al movimento: una breve animazione in due ore.', '344', 2, 15, 6],
      ['Macramè e pomeriggio creativo', 'Macramè, uncinetto e disegno: porta quello che vuoi fare.', '124', 3, 14, 5],
      ['Giochi da tavolo', 'Classici e giochi nuovi: si impara a giocare sul momento.', '413', 4, 10, 2],
    ];
    let fake = 0;
    for (const [title, desc, room, b, max, taken] of demo) {
      const roomId = (await pool.query('INSERT INTO rooms (name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id', [room])).rows[0]?.id
        ?? (await pool.query('SELECT id FROM rooms WHERE lower(name) = lower($1)', [room])).rows[0].id;
      const a = (await pool.query(
        `INSERT INTO activities (school_year_id, title, description, organizer_id, room_id, ga_day_id, first_block_id, max_participants, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'approvata') RETURNING id`,
        [year, title, desc, org, roomId, day, blocks[b - 1], max],
      )).rows[0].id;
      const s = (await pool.query('INSERT INTO activity_sessions (activity_id, ga_day_id, start_block_id) VALUES ($1,$2,$3) RETURNING id', [a, day, blocks[b - 1]])).rows[0].id;
      for (let i = 0; i < taken; i++) {
        const u = (await pool.query(
          "INSERT INTO users (login_id, first_name, last_name, class_name) VALUES ($1,'Allievo','Esempio','I1AA') RETURNING id",
          [`finto${++fake}@demo.ch`],
        )).rows[0].id;
        await pool.query("INSERT INTO user_roles (user_id, role_code) VALUES ($1,'allievo')", [u]);
        await pool.query('INSERT INTO enrollments (user_id, session_id) VALUES ($1,$2)', [u, s]);
      }
    }
  }
  await pool.end();

  console.log('\nAccount di prova (stessa password per tutti):');
  for (const [login, , , , role] of ACCOUNTS) console.log(`  ${role.padEnd(12)} ${login}`);
  process.on('SIGINT', async () => { await pg.stop().catch(() => {}); process.exit(0); });
  require('../src/index');
}

main().catch((e) => { console.error(e); process.exit(1); });
