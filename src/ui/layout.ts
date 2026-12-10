import type { NextFunction, Request, Response } from 'express';
import { Pool } from 'pg';
import { Action, can } from '../auth/permissions';
import type { RoleCode } from '../users/roles';
import { getCurrentSchoolYear } from '../users/roles';

export const SITE_NAME = 'Portale CPT Trevano';

type User = { roles: readonly RoleCode[] } | undefined;
type MenuItem = { label: string; href: string; action?: Action };

// Voci del menu: ogni voce con `action` compare solo se can(user, action). Senza `action`: ogni utente loggato.
const MENU: MenuItem[] = [
  { label: 'Home', href: '/' },
  { label: 'Attività', href: '/attivita', action: 'ga.view' },
  { label: 'Il mio programma', href: '/programma', action: 'ga.enroll' },
  { label: 'Tornei', href: '/tornei' },
  { label: 'Le mie partite', href: '/tornei/mie' },
  { label: 'Proponi attività', href: '/proponi', action: 'ga.propose' },
  { label: 'La mia attività', href: '/la-mia-attivita', action: 'ga.myActivity' },
  { label: 'Approvazione', href: '/approvazione', action: 'ga.approve' },
  { label: 'Gestione GA', href: '/gestione-ga', action: 'ga.manage' },
  { label: 'Elenco ID', href: '/admin/studenti', action: 'admin.studentList' },
  { label: 'Utenti', href: '/admin/utenti', action: 'admin.users' },
  { label: 'Inviti', href: '/admin/inviti', action: 'admin.invites' },
  { label: 'Impostazioni', href: '/admin/impostazioni', action: 'admin.settings' },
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

// Un solo foglio di stile per tutto il sito: stili sugli elementi HTML, così le pagine non hanno bisogno di classi.
const STYLE = `<meta name="viewport" content="width=device-width, initial-scale=1"><style>
:root{color-scheme:light dark;--bg:#f4f6f5;--card:#fff;--ink:#1c2521;--muted:#5c6b64;--line:#d9e0dc;--acc:#0f6b5c;--acc-ink:#fff;--acc-soft:#e3f1ed;--warn:#b54708;--warn-soft:#fef0e6;--ok:#1a7f37;--radius:10px;--shadow:0 1px 2px #0000000f,0 4px 14px #0000000a}
@media (prefers-color-scheme:dark){:root{--bg:#121816;--card:#1b2320;--ink:#e6ece9;--muted:#9aa9a2;--line:#2e3a35;--acc:#4fc2a8;--acc-ink:#0d1614;--acc-soft:#1d3a33;--warn:#f0a060;--warn-soft:#3a2a1c;--ok:#58c27a;--shadow:none}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
body>header{background:#0f6b5c;color:#fff;box-shadow:var(--shadow)}
body>header>*{max-width:68rem;margin:0 auto;padding-left:1rem;padding-right:1rem}
.site-title{margin:0;padding-top:.8rem;font-size:1.2rem}
.site-title small{font-weight:400;color:#fff;opacity:.85}
nav.menu{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center;padding-top:.6rem;padding-bottom:.7rem}
nav.menu a,nav.menu button{color:#fff;text-decoration:none;padding:.3rem .7rem;border-radius:999px;font:inherit;font-size:.92rem;background:#ffffff1f;border:0;cursor:pointer;line-height:1.3}
nav.menu a:hover,nav.menu button:hover{background:#ffffff40}
nav.menu form{margin:0 0 0 auto}
body>main{max-width:68rem;margin:1.5rem auto 3rem;padding:0 1rem}
h1{font-size:1.65rem;margin:.2rem 0 1rem;line-height:1.25}
h2{font-size:1.25rem;margin:2rem 0 .7rem}
h3{font-size:1.05rem;margin:1.4rem 0 .5rem}
p{margin:.5rem 0 .9rem}
a{color:var(--acc)}
small,.muted{color:var(--muted)}
hr{border:0;border-top:1px solid var(--line);margin:1.5rem 0}
main>section,main>article,main>form,main>fieldset,main>details,main>.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:1rem 1.2rem;margin:0 0 1rem;box-shadow:var(--shadow)}
fieldset{border:1px solid var(--line);border-radius:var(--radius);padding:.8rem 1rem;margin:0 0 1rem}
legend{font-weight:600;padding:0 .3rem}
details>summary{cursor:pointer;font-weight:600}
label{display:block;margin:.6rem 0 .25rem;font-weight:500}
label:has(input[type=checkbox]),label:has(input[type=radio]){display:flex;gap:.45rem;align-items:center;font-weight:400}
input,select,textarea{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:.5rem .65rem;max-width:100%}
input[type=checkbox],input[type=radio]{width:1.05rem;height:1.05rem;accent-color:var(--acc);padding:0}
input:not([type=checkbox]):not([type=radio]):not([type=submit]),select{min-width:min(18rem,100%)}
textarea{width:100%;min-height:6rem}
input:focus,select:focus,textarea:focus,button:focus-visible,a:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
button,input[type=submit],.button{display:inline-block;font:inherit;font-weight:600;background:var(--acc);color:var(--acc-ink);border:0;border-radius:8px;padding:.5rem 1rem;cursor:pointer;text-decoration:none;margin:.2rem .3rem .2rem 0}
button:hover,input[type=submit]:hover,.button:hover{filter:brightness(1.08)}
button[value=reject],button.secondary,button[name=action][value=save]{background:transparent;color:var(--acc);border:1px solid var(--acc)}
button:disabled{opacity:.5;cursor:not-allowed}
form{margin:0 0 1rem}
form p{margin:.5rem 0}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;margin:0 0 1.2rem;font-size:.95rem;display:block;overflow-x:auto}
@media (min-width:700px){table{display:table}}
th,td{padding:.55rem .7rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
th{background:var(--acc-soft);font-weight:600;white-space:nowrap}
tr:last-child td{border-bottom:0}
tbody tr:hover td{background:var(--acc-soft)}
ul,ol{padding-left:1.3rem}
li{margin:.2rem 0}
main>p>strong:only-child,.flash{display:block;background:var(--acc-soft);border-left:4px solid var(--acc);padding:.6rem .9rem;border-radius:6px}
.error,.warning,.avviso{background:var(--warn-soft);border-left:4px solid var(--warn);padding:.6rem .9rem;border-radius:6px}
code,pre{font-family:ui-monospace,Consolas,monospace;font-size:.9em;background:var(--acc-soft);border-radius:4px;padding:.1rem .3rem}
img{max-width:100%;height:auto}
@media (max-width:600px){body>main{margin-top:1rem}h1{font-size:1.4rem}nav.menu form{margin-left:0}th,td{padding:.45rem .5rem}}
@media print{body{background:#fff;color:#000}body>header,nav,button,form,.noprint{display:none!important}main>*{box-shadow:none!important;border-color:#ccc!important}}
</style>`;

export function renderHeader(user: User, yearName: string): string {
  const links = menuFor(user).map((i) => `<a href="${i.href}">${esc(i.label)}</a>`);
  if (user) links.push('<form method="post" action="/logout"><button>Esci</button></form>');
  return `<header><p class="site-title"><strong>${esc(SITE_NAME)}</strong>${
    yearName ? ` <small>· anno scolastico ${esc(yearName)}</small>` : ''
  }</p><nav class="menu">${links.join('')}</nav></header>`;
}

// Aggiunge intestazione e menu a ogni pagina HTML completa inviata con res.send (le pagine non devono ripeterli).
// Da montare dopo sessionMiddleware.
export function layoutMiddleware(pool: Pool) {
  return async (req: Request, res: Response, next: NextFunction) => {
    let yearName = '';
    try {
      yearName = (await getCurrentSchoolYear(pool)).name;
    } catch {
      // nessun anno corrente: l'intestazione resta senza anno
    }
    const send = res.send.bind(res);
    res.send = ((body?: unknown) => {
      if (typeof body === 'string' && /^<!doctype html>/i.test(body) && body.includes('<body>')) {
        body = body
          .replace('</head>', `${STYLE}</head>`)
          .replace('<body>', `<body>${renderHeader(req.user, yearName)}<main>`)
          .replace('</body>', '</main></body>');
      }
      return send(body as never);
    }) as Response['send'];
    next();
  };
}
