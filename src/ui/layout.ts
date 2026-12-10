import type { NextFunction, Request, Response } from 'express';
import { Pool } from 'pg';
import { Action, can } from '../auth/permissions';
import type { RoleCode } from '../users/roles';
import { getCurrentSchoolYear } from '../users/roles';
import { gaDatesLabel, listGaDays } from '../admin/settings';

export const SITE_NAME = 'Portale CPT Trevano';

type User = { roles: readonly RoleCode[] } | undefined;
type MenuItem = { label: string; href: string; action?: Action; group?: string };

// Voci del menu: ogni voce con `action` compare solo se can(user, action). Senza `action`: ogni utente loggato.
// `group` = sezione del menu (e del cartiglio in cima alla pagina).
const MENU: MenuItem[] = [
  { label: 'Home', href: '/' },
  { label: 'Attività', href: '/attivita', action: 'ga.view', group: 'Giornate autogestite' },
  { label: 'Il mio programma', href: '/programma', action: 'ga.enroll', group: 'Giornate autogestite' },
  { label: 'Proponi attività', href: '/proponi', action: 'ga.propose', group: 'Giornate autogestite' },
  { label: 'La mia attività', href: '/la-mia-attivita', action: 'ga.myActivity', group: 'Giornate autogestite' },
  { label: 'Tornei', href: '/tornei', group: 'Tornei' },
  { label: 'Le mie partite', href: '/tornei/mie', group: 'Tornei' },
  { label: 'Approvazione', href: '/approvazione', action: 'ga.approve', group: 'Gestione' },
  { label: 'Gestione GA', href: '/gestione-ga', action: 'ga.manage', group: 'Gestione' },
  { label: 'Utenti', href: '/admin/utenti', action: 'admin.users', group: 'Amministrazione' },
  { label: 'Inviti', href: '/admin/inviti', action: 'admin.invites', group: 'Amministrazione' },
  { label: 'Elenco ID', href: '/admin/studenti', action: 'admin.studentList', group: 'Amministrazione' },
  { label: 'Impostazioni', href: '/admin/impostazioni', action: 'admin.settings', group: 'Amministrazione' },
];

const GUEST_MENU: MenuItem[] = [
  { label: 'Accedi', href: '/login' },
  { label: 'Registrati', href: '/registrazione' },
];

export function menuFor(user: User): MenuItem[] {
  if (!user) return GUEST_MENU;
  return MENU.filter((i) => !i.action || can(user, i.action));
}

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Voce del menu che corrisponde alla pagina aperta (il prefisso più lungo vince: /tornei/mie prima di /tornei).
function currentItem(path: string): MenuItem | undefined {
  return [...MENU, ...GUEST_MENU]
    .filter((i) => (i.href === '/' ? path === '/' : path === i.href || path.startsWith(i.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

// Design "disegno tecnico": foglio quadrettato, inchiostro blu, cartiglio in cima alla pagina, righello per i posti.
// In modalità scura diventa una cianografia. Caratteri DIN già presenti nei sistemi (Bahnschrift su Windows,
// DIN Alternate su iPhone/Mac): nessun font da scaricare.
const STYLE = `<meta name="viewport" content="width=device-width, initial-scale=1"><style>
:root{color-scheme:light dark;
--carta:#f5f7f8;--griglia:#e2e8ec;--foglio:#fff;--inchiostro:#16324f;--tenue:#5a6b7b;--filo:#16324f40;
--giallo:#f2c230;--giallo-tenue:#fbeeb8;--rosso:#c8362e;--rosso-tenue:#f7dedb;--verde:#2f7d4f;--verde-tenue:#dcefe3;
--din:"Bahnschrift","DIN Alternate","DIN 2014","D-DIN","Barlow","Roboto Condensed","Arial Narrow",system-ui,sans-serif;
--testo:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
@media (prefers-color-scheme:dark){:root{
--carta:#0f2c4c;--griglia:#183b62;--foglio:#123559;--inchiostro:#e9f1f9;--tenue:#a3bdd6;--filo:#e9f1f950;
--giallo:#f2c230;--giallo-tenue:#4a4220;--rosso:#ff8c7f;--rosso-tenue:#4b2a35;--verde:#86d9a2;--verde-tenue:#1e4a3c}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;color:var(--inchiostro);font:16px/1.55 var(--testo);background-color:var(--carta);
background-image:linear-gradient(var(--griglia) 1px,transparent 1px),linear-gradient(90deg,var(--griglia) 1px,transparent 1px);background-size:20px 20px}
.salta{position:absolute;left:-999px}.salta:focus{left:1rem;top:.5rem;z-index:9;background:var(--giallo);color:#16324f;padding:.4rem .8rem}

/* barra in alto */
.barra{display:flex;align-items:center;gap:1rem;padding:.6rem 1.25rem;background:#16324f;color:#fff;border-bottom:3px solid var(--giallo)}
@media (prefers-color-scheme:dark){.barra{background:#0a2240}}
.marchio{display:flex;align-items:center;gap:.6rem;color:inherit;text-decoration:none;font:600 1.1rem/1.2 var(--din)}
.sigla{display:inline-grid;place-items:center;width:2.6rem;height:1.9rem;border:2px solid currentColor;font:700 .95rem var(--din);letter-spacing:.04em}
.anno{font:400 .9rem var(--din);opacity:.8}
.barra form{margin:0 0 0 auto}
.barra button{background:transparent;color:inherit;border:1px solid currentColor;padding:.3rem .8rem;margin:0}
.menu-toggle{display:none}
.menu-apri{display:none}

/* telaio: menu a sinistra, foglio di lavoro a destra */
.telaio{display:grid;grid-template-columns:15rem minmax(0,1fr);gap:2rem;max-width:76rem;margin:0 auto;padding:1.5rem 1.25rem 4rem}
nav.menu{position:sticky;top:1rem;align-self:start;display:flex;flex-direction:column;gap:1.1rem;font-family:var(--din)}
nav.menu h2{font:600 .85rem var(--din);color:var(--tenue);margin:0 0 .3rem;padding-bottom:.25rem;border-bottom:1px solid var(--filo)}
nav.menu ul{list-style:none;margin:0;padding:0}
nav.menu li{margin:0}
nav.menu a{display:block;color:var(--inchiostro);text-decoration:none;padding:.3rem .5rem;border-left:3px solid transparent}
nav.menu a:hover{border-left-color:var(--filo)}
nav.menu a[aria-current=page]{border-left-color:var(--giallo);background:var(--giallo-tenue);font-weight:600}
nav.menu .solo{display:flex;flex-wrap:wrap;gap:.25rem}

/* cartiglio: il riquadro del titolo, come nei disegni tecnici */
.cartiglio{display:grid;grid-template-columns:minmax(0,1fr) auto;border:2px solid var(--inchiostro);background:var(--foglio);margin:0 0 1.5rem}
.cartiglio h1{margin:0;padding:1rem 1.2rem;font:600 2rem/1.15 var(--din);align-self:center}
.cartiglio dl{display:grid;margin:0;border-left:2px solid var(--inchiostro);min-width:13rem}
.cartiglio dl div{padding:.35rem .8rem;border-bottom:1px solid var(--filo)}
.cartiglio dl div:last-child{border-bottom:0}
.cartiglio dt{font-size:.75rem;color:var(--tenue)}
.cartiglio dd{margin:0;font:600 1rem var(--din)}

/* testo */
main{min-width:0}
h1{font:600 2rem/1.15 var(--din);margin:0 0 1rem}
h2{font:600 1.35rem/1.25 var(--din);margin:2rem 0 .6rem}
h3{font:600 1.1rem/1.3 var(--din);margin:1.4rem 0 .4rem}
h2 a,h3 a{color:inherit}
p{margin:.45rem 0 .85rem;max-width:72ch}
a{color:var(--inchiostro);text-underline-offset:.15em}
small,.muted{color:var(--tenue)}
hr{border:0;border-top:1px solid var(--filo);margin:1.5rem 0}
ul,ol{padding-left:1.3rem}li{margin:.2rem 0}

/* riquadri: piatti, a filo d'inchiostro */
main>section,main>article,main>fieldset,main>details,.riquadro,#elenco>article{background:var(--foglio);border:1px solid var(--filo);padding:1rem 1.2rem;margin:0 0 1rem}
main>form{background:var(--foglio);border:1px solid var(--filo);padding:.8rem 1.2rem;margin:0 0 1rem}
fieldset{border:1px solid var(--filo);padding:.8rem 1rem;margin:0 0 1rem}
legend{font:600 1rem var(--din);padding:0 .3rem}
details>summary{cursor:pointer;font:600 1rem var(--din)}

/* moduli */
label{display:block;margin:.65rem 0 .25rem;font:500 .95rem var(--din)}
label:has(input[type=checkbox]),label:has(input[type=radio]){display:flex;gap:.45rem;align-items:center;font-family:var(--testo);font-weight:400}
input,select,textarea{font:inherit;color:inherit;background:var(--foglio);border:1px solid var(--filo);border-bottom:2px solid var(--inchiostro);border-radius:0;padding:.45rem .6rem;max-width:100%}
input[type=checkbox],input[type=radio]{width:1.1rem;height:1.1rem;accent-color:var(--inchiostro);padding:0}
input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=number]),select{min-width:min(18rem,100%)}
input[type=number]{width:6rem}
textarea{width:100%;min-height:6rem}
:focus-visible{outline:3px solid var(--giallo);outline-offset:2px}
button,input[type=submit],.button{display:inline-block;font:600 .95rem var(--din);background:var(--inchiostro);color:var(--carta);border:2px solid var(--inchiostro);border-radius:0;padding:.45rem 1rem;cursor:pointer;text-decoration:none;margin:.2rem .3rem .2rem 0}
button:hover,.button:hover{background:transparent;color:var(--inchiostro)}
button[value=reject],button[value=save],button.secondario{background:transparent;color:var(--inchiostro)}
button[value=reject]{border-color:var(--rosso);color:var(--rosso)}
button:disabled{opacity:.45;cursor:not-allowed}
form{margin:0 0 1rem}
form p{margin:.45rem 0}

/* tabelle: come una distinta */
table{width:100%;border-collapse:collapse;background:var(--foglio);border:1px solid var(--filo);margin:0 0 1.2rem;font-size:.95rem;display:block;overflow-x:auto}
@media (min-width:700px){table{display:table}}
th,td{padding:.5rem .7rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--filo)}
th{font:600 .9rem var(--din);border-bottom:2px solid var(--inchiostro);white-space:nowrap}
td{font-variant-numeric:tabular-nums}
tr:last-child td{border-bottom:0}

/* messaggi */
main>p:not(.stato)>strong:only-child,.flash{display:block;background:var(--giallo-tenue);border-left:4px solid var(--giallo);padding:.6rem .9rem}
.error,.errore,.avviso,.warning{display:block;background:var(--rosso-tenue);border-left:4px solid var(--rosso);padding:.6rem .9rem}
.stato strong{background:var(--giallo-tenue);border-bottom:2px solid var(--giallo);padding:.05rem .4rem;font-family:var(--din)}
.mio{background:var(--giallo-tenue);padding:.05rem .35rem}
.da-scegliere{border:2px dashed var(--rosso)!important}
.partita{background:var(--foglio);border:1px solid var(--inchiostro);padding:.3rem .6rem;margin:.4rem 0}
code,pre{font-family:ui-monospace,Consolas,monospace;font-size:.9em}
img{max-width:100%;height:auto}

/* tavola della giornata: blocchi affiancati, pause tratteggiate come una sezione */
.giornata{display:flex;border:2px solid var(--inchiostro);background:var(--foglio);margin:0 0 1rem}
.giornata .blocco{flex:1 1 0;min-width:0;padding:.7rem .9rem;border-right:1px solid var(--filo)}
.giornata .blocco:last-child{border-right:0}
.giornata .blocco p{margin:.2rem 0}
.giornata .ora{font:600 .95rem var(--din)}.giornata .ora span{font-weight:400;color:var(--tenue)}
.giornata .blocco{min-height:5.5rem}
.giornata .vuoto{background:linear-gradient(var(--giallo-tenue),var(--giallo-tenue)) left bottom/100% 4px no-repeat}
.giornata .pausa{flex:0 0 1.6rem;border-right:1px solid var(--filo);background:repeating-linear-gradient(45deg,var(--filo) 0 1px,transparent 1px 7px);position:relative}
.giornata .pausa span{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-90deg);font:500 .75rem var(--din);color:var(--tenue);white-space:nowrap;background:var(--foglio);padding:0 .3rem}
.giornata .dati{color:var(--tenue);font-size:.88rem}
ol.passi{padding-left:1.4rem}ol.passi li{margin:.35rem 0;max-width:72ch}
.stato strong+strong{margin-left:.2rem}

/* attività e righello dei posti */
.attivita h2{margin:0 0 .3rem}
.attivita .dati{color:var(--tenue);font-size:.92rem}
.sessioni{list-style:none;padding:0;margin:.6rem 0 0}
.sessioni li{display:grid;grid-template-columns:minmax(9rem,auto) minmax(8rem,1fr) auto auto;gap:.4rem 1rem;align-items:center;padding:.55rem 0;border-top:1px dashed var(--filo)}
.sessioni .quando{font:600 .95rem var(--din)}
.sessioni form{margin:0}.sessioni button{margin:0}
.righello{position:relative;height:1.1rem;border:1px solid var(--inchiostro);background:var(--foglio);
background-image:repeating-linear-gradient(90deg,transparent 0 calc(var(--passo,10%) - 2px),var(--inchiostro) calc(var(--passo,10%) - 2px) var(--passo,10%));background-size:100% 55%;background-repeat:no-repeat;background-position:bottom}
.righello::before{content:"";position:absolute;inset:0 auto 0 0;width:var(--pieno,0%);background:var(--inchiostro);transition:width .4s}
.seats{font:600 .95rem var(--din);white-space:nowrap;font-variant-numeric:tabular-nums}
.seats.pochi{color:var(--rosso)}
.seats.cambiato{animation:lampo 1.2s}
@keyframes lampo{0%{background:var(--giallo)}100%{background:transparent}}

/* telefono */
@media (max-width:860px){
.telaio{display:block;padding:1rem 1rem 3rem}
.menu-apri{display:inline-block;margin-left:auto;font:600 .95rem var(--din);border:1px solid currentColor;padding:.3rem .8rem;cursor:pointer}
.barra form{margin-left:.5rem}
nav.menu{display:none;position:static;background:var(--foglio);border:2px solid var(--inchiostro);padding:1rem;margin:0 0 1rem}
.menu-toggle:checked~.telaio nav.menu{display:flex}
.cartiglio{grid-template-columns:1fr}
.cartiglio dl{border-left:0;border-top:2px solid var(--inchiostro);grid-template-columns:repeat(auto-fit,minmax(8rem,1fr))}
.cartiglio dl div{border-bottom:0;border-right:1px solid var(--filo)}
.cartiglio h1,h1{font-size:1.55rem}
.sessioni li{grid-template-columns:1fr auto}
.sessioni .righello{grid-column:1/-1}
.giornata{flex-direction:column}.giornata .blocco{border-right:0;border-bottom:1px solid var(--filo)}.giornata .pausa{flex-basis:1.4rem;border-right:0;border-bottom:1px solid var(--filo)}.giornata .pausa span{transform:translate(-50%,-50%)}
.anno{display:none}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
@media print{body{background:#fff;color:#000}.barra,nav.menu,.menu-apri,button,form,.noprint{display:none!important}.telaio{display:block;padding:0}}
</style>`;

function renderMenu(user: User, path: string): string {
  const items = menuFor(user);
  const cur = currentItem(path);
  const link = (i: MenuItem) => `<li><a href="${i.href}"${cur?.href === i.href ? ' aria-current="page"' : ''}>${esc(i.label)}</a></li>`;
  const groups = new Map<string, MenuItem[]>();
  for (const i of items) groups.set(i.group ?? '', [...(groups.get(i.group ?? '') ?? []), i]);
  return `<nav class="menu" aria-label="Menu principale">${[...groups]
    .map(([g, list]) => (g ? `<div><h2>${esc(g)}</h2><ul>${list.map(link).join('')}</ul></div>` : `<ul>${list.map(link).join('')}</ul>`))
    .join('')}</nav>`;
}

export function renderHeader(user: User, yearName: string): string {
  return `<a class="salta" href="#contenuto">Vai al contenuto</a>
<input type="checkbox" id="menu-toggle" class="menu-toggle">
<header class="barra"><a class="marchio" href="/"><span class="sigla">CPT</span><span>${esc(SITE_NAME)}${
    yearName ? ` <span class="anno">anno scolastico ${esc(yearName)}</span>` : ''
  }</span></a><label class="menu-apri" for="menu-toggle">Menu</label>${
    user ? '<form method="post" action="/logout"><button>Esci</button></form>' : ''
  }</header>`;
}

// Il primo <h1> della pagina diventa il cartiglio: titolo a sinistra, sezione, anno e giornata GA a destra.
function cartiglio(body: string, section: string, yearName: string, gaDates: string): string {
  const cells = [
    section && ['Sezione', section],
    yearName && ['Anno scolastico', yearName],
    gaDates && ['Giornata GA', gaDates],
  ].filter(Boolean) as string[][];
  return body.replace(
    /<h1>([\s\S]*?)<\/h1>/,
    (_m, title) =>
      `<div class="cartiglio"><h1>${title}</h1>${
        cells.length ? `<dl>${cells.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''
      }</div>`,
  );
}

// Aggiunge intestazione, menu e cartiglio a ogni pagina HTML completa inviata con res.send
// (le pagine non devono ripeterli). Da montare dopo sessionMiddleware.
export function layoutMiddleware(pool: Pool) {
  return async (req: Request, res: Response, next: NextFunction) => {
    let yearName = '';
    let gaDates = '';
    try {
      yearName = (await getCurrentSchoolYear(pool)).name;
      gaDates = gaDatesLabel(await listGaDays(pool));
    } catch {
      // nessun anno corrente: l'intestazione resta senza anno
    }
    const send = res.send.bind(res);
    res.send = ((body?: unknown) => {
      if (typeof body === 'string' && /^<!doctype html>/i.test(body) && body.includes('<body>')) {
        const section = currentItem(req.path)?.group ?? '';
        const [head, rest] = [body.slice(0, body.indexOf('<body>')), body.slice(body.indexOf('<body>') + 6)];
        body =
          head.replace('</head>', `${STYLE}</head>`) +
          `<body>${renderHeader(req.user, yearName)}<div class="telaio">${renderMenu(req.user, req.path)}<main id="contenuto">` +
          cartiglio(rest, section, yearName, gaDates).replace('</body>', '</main></div></body>');
      }
      return send(body as never);
    }) as Response['send'];
    next();
  };
}
