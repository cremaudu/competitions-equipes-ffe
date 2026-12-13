// Relais FFE : lit les pages publiques d'echecs.asso.fr et les renvoie en JSON.
// Aucune écriture vers la FFE ici (l'envoi du PV sera un module séparé).
const FFE = 'https://www.echecs.asso.fr/';
const UA = 'Mozilla/5.0 (competitions-equipes-ffe relais)';

const ENT = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', icirc: 'î', iuml: 'ï',
  ucirc: 'û', ugrave: 'ù', euml: 'ë', oelig: 'œ', Eacute: 'É', Egrave: 'È', Ecirc: 'Ê', Agrave: 'À', Ccedil: 'Ç',
  euro: '€', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', deg: '°', hellip: '…', ndash: '–', mdash: '—', bull: '•',
};
const car = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } }; // emojis compris (&#x1F3C6;)
const decode = (s) =>
  s.replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => car(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => car(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => ENT[n] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
const cells = (row) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);

export function parseGroupe(html) {
  const rondes = [];
  const parts = html.split(/Ronde&nbsp;(\d+)/);
  for (let i = 1; i < parts.length; i += 2) {
    const matchs = [];
    for (const m of parts[i + 1].matchAll(/<tr id="[^"]*RowMatch"[^>]*>([\s\S]*?)<\/tr>/g)) {
      const c = cells(m[1]).map(decode);
      if (c.length >= 5) matchs.push({ dom: c[0], sd: c[1], se: c[3], ext: c[4] });
    }
    if (matchs.length) rondes.push({ n: +parts[i], matchs });
  }
  const classement = [];
  const re = /<td align=right>(\d+)<\/td>\s*<td align=left><a[^>]*ClubRef=(\d+)[^>]*>([^<]+)<\/a><\/td>((?:\s*<td align=right>[^<]*<\/td>){5})/g;
  for (const m of html.matchAll(re)) {
    const v = cells(m[4]).map(decode);
    classement.push({ pl: +m[1], clubRef: +m[2], equipe: decode(m[3]), pts: v[0], j: v[1], d: v[2], p: v[3], c: v[4] });
  }
  const titre = [...html.matchAll(/<option selected="selected" value="\d+">([^<]+)<\/option>/g)].map((m) => decode(m[1]));
  return { titre: titre.join(' · '), rondes, classement };
}

// Page de détail d'une ronde : [{ dom, score, ext, parties: [{ g, res, d }] }]
export function parseRonde(html) {
  const matchs = [];
  for (const m of html.matchAll(/<tr id="[^"]*RepeaterRonde[^"]*RowMatch(Titre|Detail)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    const c = cells(m[2]).map(decode);
    if (c.length < 3) continue;
    if (m[1] === 'Titre') matchs.push({ dom: c[0], score: c[1], ext: c[2], parties: [] });
    else matchs.at(-1)?.parties.push({ g: c[0], res: c[1], d: c[2] });
  }
  return matchs;
}

export function parseJoueurs(html) {
  const out = [];
  for (const m of html.matchAll(/<tr class=liste_(?:clair|fonce)>([\s\S]*?)<\/tr>/g)) {
    const raw = cells(m[1]);
    if (raw.length < 10) continue;
    const c = raw.map(decode);
    out.push({ nom: c[1], elo: c[4], cat: c[7], club: c[9], id: +(raw[3].match(/Id=(\d+)/)?.[1] ?? 0) });
  }
  return out;
}

export function parseClub(html) {
  const out = [];
  const re = /<td align=left><a href="ListeJoueurs\.aspx\?Action=EQUIPE&(?:amp;)?Equipe=(\d+)"[^>]*>([^<]+)<\/a><\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*><a[^>]*Groupe=(\d+)[^>]*>([^<]*)<\/a>/g;
  for (const m of html.matchAll(re)) {
    out.push({ id: +m[1], nom: decode(m[2]), competition: decode(m[3]), division: decode(m[4]), groupe: +m[5], groupeNom: decode(m[6]) });
  }
  return out;
}

// Feuille papier vierge d'un groupe (EquipesPV) + calendrier (dates et lieux) : de quoi imprimer la feuille d'un match
export function parseImprime(pv, cal) {
  const span = (id) => pv.match(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? '';
  const rondes = [];
  const parts = cal.split(/Ronde&nbsp;(\d+)/);
  for (let i = 1; i < parts.length; i += 2) {
    const matchs = [];
    for (const m of parts[i + 1].matchAll(/<tr id="[^"]*RowMatch"[^>]*>([\s\S]*?)<\/tr>/g)) {
      const c = cells(m[1]).map(decode);
      const d = c[4]?.match(/(\d\d\/\d\d)\/(\d\d)(?!\d)/);
      if (c.length >= 6) matchs.push({ dom: c[0], ext: c[3], date: d ? `${d[1]}/20${d[2]}` : '', lieu: c[5] });
    }
    if (matchs.length) rondes.push({ n: +parts[i], matchs });
  }
  return {
    competition: decode(span('LabelCompetition')),
    echiquiers: [...pv.matchAll(/<p class=Clubs>\d+ [BN]<\/p>/g)].length / 2,
    pied: span('LabelSaison').split(/<br[^>]*>/).map(decode).filter(Boolean),
    rondes,
  };
}

/* ---------- Partie authentifiée : connexion et formulaire SaisiePV.aspx ---------- */
const P = 'ctl00$ContentPlaceHolderMain$';
const CIBLES = ['SelectCompetition', 'SelectDivision', 'SelectGroupe', 'DropDownEquipeBlanc', 'DropDownEquipeNoir', 'LinkCmdSave'];
const attr = (tag, n) => tag.match(new RegExp('\\s' + n + '="([^"]*)"', 'i'))?.[1];
const val = (s) => decode(s ?? '');
const fusion = (cookie, r) => {
  const jar = new Map((cookie ? cookie.split('; ') : []).map((c) => [c.split('=')[0], c]));
  for (const c of r.headers.getSetCookie?.() ?? []) { const kv = c.split(';')[0]; jar.set(kv.split('=')[0], kv); }
  return [...jar.values()].join('; ');
};

// Lit le formulaire ASP.NET comme le ferait un navigateur : champs envoyés, listes et leurs options.
export function parseForm(html) {
  const i = html.indexOf('id="aspnetForm"');
  const h = i < 0 ? '' : html.slice(i);
  const champs = {}, options = {};
  for (const m of h.matchAll(/<input\b[^>]*>/gi)) {
    const t = m[0], name = attr(t, 'name'), type = (attr(t, 'type') ?? 'text').toLowerCase();
    if (!name || /\sdisabled/i.test(t) || !['hidden', 'text'].includes(type)) continue;
    champs[name] = name.startsWith('__') ? attr(t, 'value') ?? '' : val(attr(t, 'value'));
  }
  // Les attributs d'un textarea peuvent contenir « > » (script de limite de longueur) : le contenu est ce qui suit le dernier « > ».
  for (const m of h.matchAll(/<textarea\b([\s\S]*?)<\/textarea>/gi)) {
    const name = attr(m[1], 'name'), fin = m[1].lastIndexOf('>');
    if (name && fin >= 0) champs[name] = val(m[1].slice(fin + 1));
  }
  for (const m of h.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)) {
    const name = attr(m[1], 'name');
    if (!name) continue;
    const opts = [...m[2].matchAll(/<option\b([^>]*)>([^<]*)/gi)].map((o) => ({ v: val(attr(o[1], 'value')), t: val(o[2]), s: /selected/i.test(o[1]) }));
    const court = name.replace(P, '');
    if (CIBLES.includes(court)) options[court] = opts.map(({ v, t }) => ({ v, t }));
    if (!/\sdisabled/i.test(m[1])) champs[name] = (opts.find((o) => o.s) ?? opts[0])?.v ?? '';
  }
  const calc = h.match(/CalculerPoints\((\d+),\s*'(\w+)'\)/);
  const texte = decode(h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<select[\s\S]*?<\/select>/gi, ' ').replace(/<[^>]+>/g, ' ')).split('Copyright')[0];
  return {
    champs, options, texte: texte.slice(0, 1500),
    echiquiers: Object.keys(champs).filter((k) => k.endsWith('$TextNrFFEBl')).length,
    regle: calc?.[2] ?? '',
    pret: (P + 'DropDownEquipeBlanc') in champs,
  };
}

// Connexion sur Connect.aspx. Renvoie le cookie de session, ou null si les identifiants sont refusés.
async function login(identifiant, password) {
  const h = { 'User-Agent': UA };
  const r1 = await fetch(FFE + 'Connect.aspx', { headers: h });
  const html = await r1.text();
  let cookie = fusion('', r1);
  const body = new URLSearchParams();
  for (const m of html.matchAll(/<input type="hidden" name="(__[A-Z]+)" id="[^"]*" value="([^"]*)"/g)) body.set(m[1], m[2]);
  body.set(P + 'TextLogin', identifiant);
  body.set(P + 'TextPassword', password);
  body.set(P + 'ImgCmdConnect.x', '10');
  body.set(P + 'ImgCmdConnect.y', '10');
  const r2 = await fetch(FFE + 'Connect.aspx', {
    method: 'POST', redirect: 'manual', body,
    headers: { ...h, 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
  });
  cookie = fusion(cookie, r2);
  if (r2.status >= 300 && r2.status < 400) return cookie;
  if (!r2.ok) throw new Error('FFE ' + r2.status);
  return (await r2.text()).includes('TextPassword') ? null : cookie;
}

// Une requête sur SaisiePV.aspx (GET d'ouverture ou postback). Une redirection = session perdue.
async function saisie(cookie, body) {
  const r = await fetch(FFE + 'SaisiePV.aspx', {
    method: body ? 'POST' : 'GET', redirect: 'manual', body,
    headers: { 'User-Agent': UA, Cookie: cookie, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
  });
  if (r.status >= 300 && r.status < 400) throw new Error('session FFE expirée');
  if (!r.ok) throw new Error('FFE ' + r.status);
  return { cookie: fusion(cookie, r), ...parseForm(await r.text()) };
}

/* ---------- Pages publiques : copie durable dans KV (env.CACHE) ----------
   Le relais sert toujours sa copie si elle existe (réponse immédiate) et indique son âge (en-tête X-Age).
   La copie est renouvelée par ?fresh (bouton Actualiser, ou appli quand la copie est trop vieille)
   et par la tâche planifiée du lundi matin (scheduled). */
const pGroupe = (id) => 'Equipes.aspx?Groupe=' + id;
const pClub = (ref) => 'ListeEquipes.aspx?ClubRef=' + ref;
const pPV = (id) => 'EquipesPV.aspx?Lire=1&Ref=' + id;
const pCalendrier = (id) => `EquipesCalendrier.aspx?Ref=${id}&Saison=3000`;
const pJoueurs = (id) => 'ListeJoueurs.aspx?Action=EQUIPE&Equipe=' + id;

async function ffe(path, env, fresh) {
  if (!fresh) {
    const c = await env.CACHE.getWithMetadata('p:' + path);
    if (c.value) return { text: c.value, t: c.metadata?.t ?? 0 };
  }
  const r = await fetch(FFE + path, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error('FFE ' + r.status);
  const text = await r.text();
  const t = Date.now();
  // Une page tronquée ou d'erreur ne remplace pas une bonne copie
  if (/id="(aspnetForm|FormNavigation)"/.test(text)) await env.CACHE.put('p:' + path, text, { metadata: { t } });
  return { text, t };
}

// Détail d'une ronde : postback public sur le lien « Ronde n » de la page du groupe
// force : ignore la copie existante sans relire la page du groupe (recharge du lundi)
async function detailRonde(groupe, n, env, fresh, force) {
  const cle = `r:${groupe}:${n}`;
  const c = await env.CACHE.getWithMetadata(cle, 'json');
  // Une ronde entièrement jouée ne change plus ; sinon la copie vaut 10 minutes
  if (!force && c.value && (c.metadata?.finie ? !fresh : Date.now() - c.metadata.t < 600000 && !fresh)) return { data: c.value, t: c.metadata.t, finie: c.metadata.finie };
  // La copie de la page du groupe suffit pour le postback (le détail est lu en direct) ; relue seulement si la ronde n'y figure pas
  const lien = (html) => [...html.matchAll(/__doPostBack\('([^']*LinkCmdRonde)',''\)"[^>]*>\s*Ronde&nbsp;(\d+)/g)].find((x) => +x[2] === +n)?.[1];
  let { text: html } = await ffe(pGroupe(groupe), env, false);
  if (!lien(html)) html = (await ffe(pGroupe(groupe), env, true)).text;
  const cible = lien(html);
  if (!cible) throw new Error('ronde inconnue');
  const body = new URLSearchParams(parseForm(html).champs);
  body.set('__EVENTTARGET', cible);
  body.set('__EVENTARGUMENT', '');
  const r = await fetch(FFE + pGroupe(groupe), { method: 'POST', body, headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' } });
  if (!r.ok) throw new Error('FFE ' + r.status);
  const data = parseRonde(await r.text());
  const t = Date.now(), finie = data.length > 0 && data.every((x) => /\d/.test(x.score));
  if (data.length) await env.CACHE.put(cle, JSON.stringify(data), { metadata: { t, finie } });
  return { data, t, finie };
}

const json = (data, status = 200, t) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(t ? { 'X-Age': String(Math.round((Date.now() - t) / 1000)) } : {}) },
  });
const page = async (path, parse, env, fresh) => { const { text, t } = await ffe(path, env, fresh); return json(parse(text), 200, t); };

/* ---------- Tâche planifiée : recharge toutes les copies le lundi matin ----------
   Le site FFE met ~30 s par page : chaque déclenchement (toutes les 5 min) traite quelques pages
   d'une file d'attente gardée dans KV, jusqu'à épuisement. */
const PAR_PASSAGE = 4;

/* ---------- Réglages ----------
   Valeurs de public/config.js (lues par expressions régulières : clés au nom unique, valeurs littérales simples),
   remplacées par celles enregistrées depuis la page /admin (clé KV « reglages », hors saison). Elles s'appliquent
   aussi à l'appli, par /api/config.js. */
let baseMemo; // config.js lu une fois par instance du worker (un déploiement en crée de nouvelles)
function base(env) {
  return (baseMemo ??= (async () => {
    const js = await (await env.ASSETS.fetch(new Request('https://assets/config.js'))).text();
    const chaine = (k) => js.match(new RegExp('^\\s*' + k + ':\\s*([\'"])(.*?)\\1', 'm'))?.[2];
    const nombre = (k) => +(js.match(new RegExp('^\\s*' + k + ':\\s*(\\d+)', 'm'))?.[1] ?? 0);
    const liste = (k) => (js.match(new RegExp('^\\s*' + k + ':\\s*\\[([^\\]]*)\\]', 'm'))?.[1] ?? '').split(',').map(Number).filter(Boolean);
    const couleur = (k, d) => js.match(new RegExp('\\b' + k + ":\\s*'(#[0-9a-fA-F]{6})'"))?.[1] ?? d;
    const nom = chaine('nom') ?? '';
    return {
      saison: chaine('saison') ?? '', appli: chaine('appli') ?? 'Équipes FFE',
      club: { nom, titre: chaine('titre') ?? '', nomComplet: chaine('nomComplet') ?? '', ref: nombre('ref'), logo: chaine('logo') ?? '' },
      couleurs: { entete: couleur('entete', '#161616'), accent: couleur('accent', '#f6c500'), bouton: couleur('bouton', '#0070c0') },
      groupes: liste('groupes'), groupesJeunes: liste('groupesJeunes'), echiquiers: nombre('echiquiers') || 5,
    };
  })());
}
// Réglages en vigueur (forme de window.CONFIG). env : celui du worker, sans préfixe de saison.
async function reglages(env) {
  const b = await base(env), k = await env.CACHE.get('reglages', 'json');
  return k ? { ...b, ...k, club: { ...b.club, ...k.club }, couleurs: { ...b.couleurs, ...k.couleurs } } : b;
}
// Ce dont le relais a besoin : saison, club et groupes suivis (adultes et jeunes)
async function config(env) {
  const o = await reglages(env);
  return { appli: o.appli, entete: o.couleurs.entete, saison: o.saison, club: o.club.ref, groupes: [...o.groupes, ...o.groupesJeunes] };
}

class Refus extends Error { constructor(status, message) { super(message); this.status = status; } }
// Réglages envoyés par la page /admin : vérifiés champ par champ (Refus 400 sinon)
function valider(o) {
  const err = (m) => { throw new Refus(400, m); };
  const texte = (v, max, nom) => (typeof v === 'string' && v.trim().length <= max ? v.trim() : err(nom + ' : ' + max + ' caractères au plus'));
  const couleur = (v) => (/^#[0-9a-fA-F]{6}$/.test(v ?? '') ? v : err('couleur invalide'));
  const groupes = (v, nom) => (Array.isArray(v) && v.length <= 30 && v.every((g) => Number.isInteger(g) && g > 0 && g < 1e7) ? [...new Set(v)] : err(nom + ' : numéros de groupe FFE attendus'));
  const s = String(o.saison ?? '').match(/^(\d{4})-(\d{4})$/);
  if (!s || +s[2] !== +s[1] + 1) err('saison : de la forme 2026-2027');
  const c = o.club ?? {};
  const logo = texte(c.logo ?? '', 200, 'logo');
  if (logo && !/^[\w.\/-]+$/.test(logo) && !/^https:\/\/\S+$/.test(logo)) err('logo : nom de fichier de public/ ou adresse https');
  if (!Number.isInteger(c.ref) || c.ref <= 0) err('numéro FFE du club invalide');
  const adultes = groupes(o.groupes, 'groupes adultes'), jeunes = groupes(o.groupesJeunes, 'groupes jeunes');
  if (!adultes.length && !jeunes.length) err('au moins un groupe à suivre');
  if (adultes.some((g) => jeunes.includes(g))) err('un groupe ne peut pas être à la fois adultes et jeunes');
  if (!Number.isInteger(o.echiquiers) || o.echiquiers < 1 || o.echiquiers > 16) err("nombre d'échiquiers : de 1 à 16");
  return {
    saison: o.saison, appli: texte(o.appli, 60, "nom de l'appli") || err("nom de l'appli vide"),
    club: {
      nom: texte(c.nom, 40, 'nom du club') || err('nom du club vide'), titre: texte(c.titre ?? '', 40, 'titre'),
      nomComplet: texte(c.nomComplet ?? '', 80, 'nom complet'), ref: c.ref, logo,
    },
    couleurs: { entete: couleur(o.couleurs?.entete), accent: couleur(o.couleurs?.accent), bouton: couleur(o.couleurs?.bouton) },
    groupes: adultes, groupesJeunes: jeunes, echiquiers: o.echiquiers,
  };
}

/* Page /admin : protégée par le mot de passe ADMIN_MDP (secret Cloudflare : npx wrangler secret put ADMIN_MDP ;
   en local : .dev.vars), envoyé dans l'en-tête Authorization: Bearer. Sans secret, l'administration est fermée. */
function autorise(req, env) {
  const mdp = env.ADMIN_MDP, recu = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  if (!mdp) throw new Refus(503, "mot de passe d'administration non configuré (npx wrangler secret put ADMIN_MDP)");
  let diff = mdp.length ^ recu.length; // comparaison en temps constant
  for (let i = 0; i < mdp.length; i++) diff |= mdp.charCodeAt(i) ^ recu.charCodeAt(i);
  if (diff) throw new Refus(401, 'mot de passe incorrect');
}
async function admin(req, env, chemin) {
  autorise(req, env);
  if (chemin === 'etat' && req.method === 'GET') {
    return { reglages: await reglages(env), defaut: await base(env), modifie: !!(await env.CACHE.get('reglages')) };
  }
  if (chemin === 'config' && req.method === 'POST') {
    let o;
    try { o = await req.json(); } catch { throw new Refus(400, 'JSON attendu'); }
    o = valider(o);
    await env.CACHE.put('reglages', JSON.stringify(o));
    return { reglages: o };
  }
  if (chemin === 'config' && req.method === 'DELETE') { await env.CACHE.delete('reglages'); return { reglages: await base(env) }; }
  throw new Refus(404, 'inconnu');
}

// Toutes les copies sont rangées sous la saison des réglages : la FFE réattribue les numéros de groupe
// d'une saison à l'autre, changer la saison repart donc de copies neuves.
async function parSaison(env) {
  const prefixe = (await config(env)).saison + ':';
  const kv = env.CACHE;
  return {
    ...env,
    CACHE: {
      get: (k, ...a) => kv.get(prefixe + k, ...a),
      getWithMetadata: (k, ...a) => kv.getWithMetadata(prefixe + k, ...a),
      put: (k, ...a) => kv.put(prefixe + k, ...a),
    },
  };
}

export async function recharger(envBrut, maintenant = Date.now()) {
  const env = await parSaison(envBrut);
  const cfg = await config(envBrut);
  let e = await env.CACHE.get('cron:etat', 'json');
  // Nouveau cycle si le précédent a démarré il y a plus de 6 jours
  if (!e || maintenant - e.debut > 6 * 86400000) {
    e = { debut: maintenant, file: [pClub(cfg.club), ...cfg.groupes.map(pGroupe)], vus: [] };
    e.vus = [...e.file];
  }
  const ajouter = (x) => { if (!e.vus.includes(x)) { e.vus.push(x); e.file.push(x); } };
  for (let i = 0; i < PAR_PASSAGE && e.file.length; i++) {
    const item = e.file[0];
    try {
      if (item.startsWith('ronde:')) {
        const [, g, n, force] = item.split(':');
        await detailRonde(g, n, env, false, !!force); // sauf la dernière, les rondes terminées déjà copiées ne sont pas redemandées
      } else {
        const { text } = await ffe(item, env, true);
        let m;
        if ((m = item.match(/Groupe=(\d+)/))) {
          // Du groupe découlent : les clubs adverses, puis le détail des rondes jouées
          const g = parseGroupe(text);
          g.classement.forEach((c) => ajouter(pClub(c.clubRef)));
          ajouter(pPV(m[1]));
          ajouter(pCalendrier(m[1]));
          const jouees = g.rondes.filter((r) => r.matchs.some((x) => /\d/.test(x.sd)));
          // La dernière ronde jouée est toujours rechargée (corrections tardives du directeur de groupe)
          jouees.forEach((r, i) => ajouter(`ronde:${m[1]}:${r.n}${i === jouees.length - 1 ? ":force" : ""}`));
        } else if (item.includes('ClubRef=')) {
          // Du club découlent : les listes de joueurs de ses équipes engagées dans les groupes suivis
          parseClub(text).filter((q) => cfg.groupes.includes(q.groupe)).forEach((q) => ajouter(pJoueurs(q.id)));
        }
      }
      e.file.shift();
    } catch {
      // Page en échec : remise en fin de file, 3 essais au plus
      e.file.shift();
      e.echecs = { ...e.echecs, [item]: (e.echecs?.[item] ?? 0) + 1 };
      if (e.echecs[item] < 3) e.file.push(item);
    }
  }
  e.maj = maintenant;
  await env.CACHE.put('cron:etat', JSON.stringify(e));
  return { reste: e.file.length, faits: e.vus.length - e.file.length };
}

export default {
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(recharger(env));
  },
  async fetch(req, envBrut, ctx) {
    const u = new URL(req.url);
    const fresh = u.searchParams.has('fresh');
    try {
      const env = await parSaison(envBrut);
      let m;
      // Réglages de la page /admin appliqués à l'appli (chargé après config.js ; hors ligne, l'appli garde la dernière version)
      if (u.pathname === '/api/config.js') {
        return new Response(`window.CONFIG = ${JSON.stringify(await reglages(envBrut))};
window.CONFIG_RELAIS = true;
`, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' } });
      }
      if (u.pathname.startsWith('/api/admin/')) {
        try { return json(await admin(req, envBrut, u.pathname.slice('/api/admin/'.length))); }
        catch (e) { if (e instanceof Refus) return json({ erreur: e.message }, e.status); throw e; }
      }
      // Manifeste de l'appli installée : nom et couleur des réglages
      if (u.pathname === '/manifest.webmanifest') {
        const cfg = await config(envBrut);
        return new Response(JSON.stringify({
          name: cfg.appli, short_name: 'Équipes FFE', start_url: '/', display: 'standalone', background_color: '#f4f4f2', theme_color: cfg.entete,
          icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
        }), { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' } });
      }
      if ((m = u.pathname.match(/^\/api\/groupe\/(\d+)\/ronde\/(\d+)$/))) {
        const d = await detailRonde(m[1], m[2], env, fresh);
        return json(d.data, 200, d.t);
      }
      if ((m = u.pathname.match(/^\/api\/groupe\/(\d+)\/papier$/))) {
        const pv = await ffe(pPV(m[1]), env, fresh), cal = await ffe(pCalendrier(m[1]), env, fresh);
        const d = parseImprime(pv.text, cal.text);
        // La feuille vierge « Interclubs » a toujours 8 lignes, même en N4 (6 échiquiers) : dès qu'une ronde
        // est jouée, on compte ses parties (la FFE complète avec des lignes vides, à ignorer).
        const g = parseGroupe((await ffe(pGroupe(m[1]), env)).text);
        if (/ · Nationale 4 · /.test(g.titre)) d.echiquiers = 6; // avant la première ronde
        const jouee = g.rondes.find((r) => r.matchs.some((x) => /\d/.test(x.sd)));
        if (jouee) {
          const { data } = await detailRonde(m[1], jouee.n, env);
          d.echiquiers = Math.max(0, ...data.map((x) => x.parties.filter((p) => p.g || p.d).length)) || d.echiquiers;
        }
        return json(d, 200, Math.min(pv.t, cal.t));
      }
      if ((m = u.pathname.match(/^\/api\/groupe\/(\d+)$/))) return page(pGroupe(m[1]), parseGroupe, env, fresh);
      if ((m = u.pathname.match(/^\/api\/equipe\/(\d+)\/joueurs$/))) return page(pJoueurs(m[1]), parseJoueurs, env, fresh);
      if ((m = u.pathname.match(/^\/api\/club\/(\d+)\/equipes$/))) return page(pClub(m[1]), parseClub, env, fresh);
      // État de la recharge planifiée (diagnostic)
      if (u.pathname === '/api/cron') {
        const e = await env.CACHE.get('cron:etat', 'json');
        return json(e ? { debut: new Date(e.debut).toISOString(), maj: new Date(e.maj).toISOString(), faits: e.vus.length - e.file.length, reste: e.file.length, echecs: e.echecs ?? {} } : { etat: 'jamais lancée' });
      }
      if (req.method === 'POST') {
        const d = await req.json();
        if (u.pathname === '/api/connexion') {
          if (!d.login || !d.password) return json({ ok: false });
          return json({ ok: !!(await login(String(d.login), String(d.password))) });
        }
        // Ouvre le formulaire de saisie : connexion puis chargement de SaisiePV.aspx
        if (u.pathname === '/api/pv/ouvrir') {
          const cookie = await login(String(d.login ?? ''), String(d.password ?? ''));
          if (!cookie) return json({ erreur: 'identifiants refusés par la FFE' }, 403);
          return json(await saisie(cookie));
        }
        // Rejoue un postback du formulaire. L'enregistrement (LinkCmdSave) exige confirme: true.
        if (u.pathname === '/api/pv/etape') {
          if (!CIBLES.includes(d.cible) || !d.cookie || typeof d.champs !== 'object') return json({ erreur: 'requête invalide' }, 400);
          if (d.cible === 'LinkCmdSave' && d.confirme !== true) return json({ erreur: 'enregistrement non confirmé' }, 400);
          const body = new URLSearchParams(d.champs);
          body.set('__EVENTTARGET', P + d.cible);
          body.set('__EVENTARGUMENT', '');
          return json(await saisie(String(d.cookie), body));
        }
      }
      if (u.pathname === '/api/recherche') {
        // action : j1 = joueur (code FFE + Elo), jr = capitaine, ar = arbitre
        const action = u.searchParams.get('action');
        const club = u.searchParams.get('club') ?? '';
        const q = (u.searchParams.get('q') ?? '').trim();
        if (!['j1', 'jr', 'ar'].includes(action) || !/^\d*$/.test(club) || q.length < 2) return json([]);
        const qs = new URLSearchParams({ action, q, limit: '15' });
        if (club) qs.set('club', club);
        const r = await fetch(FFE + 'AutoComplete.ashx?' + qs, { headers: { 'User-Agent': UA } });
        return json((await r.text()).split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
      }
      return json({ erreur: 'inconnu' }, 404);
    } catch (e) {
      return json({ erreur: String(e.message || e) }, 502);
    }
  },
};
