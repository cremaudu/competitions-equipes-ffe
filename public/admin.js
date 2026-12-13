/* Page /admin : réglages de l'appli (remplacent ceux de config.js), gardés par le relais dans KV.
   Mot de passe vérifié par le relais à chaque appel ; gardé le temps de la session de l'onglet (sessionStorage). */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let mdp = sessionStorage.getItem('mdp') ?? '';

async function api(chemin, { method = 'GET', body } = {}) {
  const r = await fetch('/api/admin/' + chemin, {
    method, headers: { Authorization: 'Bearer ' + mdp, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({ erreur: 'réponse illisible (' + r.status + ')' }));
  if (r.status === 401) { deconnecter(d.erreur); throw new Error(d.erreur); }
  if (!r.ok) throw new Error(d.erreur || 'erreur ' + r.status);
  return d;
}

function deconnecter(msg = '') {
  mdp = '';
  sessionStorage.removeItem('mdp');
  $('admin').hidden = true;
  $('connexion').hidden = false;
  $('connexion-err').textContent = msg;
  $('mdp').focus();
}

const liste = (id) => [...new Set(($(id).value.match(/\d+/g) ?? []).map(Number))];
function remplir(o, modifie) {
  $('saison').value = o.saison;
  $('appli').value = o.appli;
  for (const k of ['ref', 'nom', 'titre', 'nomComplet', 'logo']) $(k).value = o.club[k] ?? '';
  $('groupes').value = o.groupes.join(', ');
  $('groupesJeunes').value = o.groupesJeunes.join(', ');
  $('echiquiers').value = o.echiquiers;
  for (const k of ['entete', 'accent', 'bouton']) $(k).value = o.couleurs[k];
  $('equipes').innerHTML = '';
  $('reglages-origine').textContent = modifie ? 'Réglages enregistrés ici (ils remplacent ceux de config.js).' : "Réglages de config.js (rien d'enregistré ici).";
}

async function charger() {
  const d = await api('etat');
  $('connexion').hidden = true;
  $('admin').hidden = false;
  remplir(d.reglages, d.modifie);
  cron();
}

async function cron() {
  try {
    const c = await (await fetch('/api/cron')).json();
    const h = (iso) => new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    $('cron').textContent = c.debut ? `Dernière recharge : commencée ${h(c.debut)}, ${c.faits} pages lues${c.reste ? ', ' + c.reste + ' à lire' : ''}${Object.keys(c.echecs ?? {}).length ? ', ' + Object.keys(c.echecs).length + ' en échec' : ''}.` : 'Aucune recharge pour cette saison.';
  } catch { $('cron').textContent = ''; }
}

// Bouton occupé le temps d'un appel, message de résultat ou d'erreur dans `etat`
async function action(bouton, etat, attente, f) {
  bouton.disabled = true;
  $(etat).className = 'note';
  $(etat).textContent = attente;
  try { $(etat).textContent = await f(); } catch (e) { $(etat).className = 'note err'; $(etat).textContent = e.message; }
  bouton.disabled = false;
}

$('connexion').onsubmit = (e) => {
  e.preventDefault();
  mdp = $('mdp').value;
  sessionStorage.setItem('mdp', mdp);
  charger().catch((err) => ($('connexion-err').textContent = err.message));
};
$('deconnexion').onclick = () => deconnecter();

// Équipes du club (fiche ListeEquipes.aspx, page publique) : un choix par groupe, reporté dans les deux champs de groupes
$('chercher').onclick = (e) => {
  const ref = +$('ref').value;
  if (!Number.isInteger(ref) || ref <= 0) { $('equipes').innerHTML = '<p class="note err">Numéro FFE du club à renseigner d\'abord.</p>'; return; }
  action(e.target, 'reglages-etat', 'Lecture de la fiche du club (jusqu\'à 30 s si le relais ne l\'a pas encore)…', async () => {
    const r = await fetch(`/api/club/${ref}/equipes`);
    const eqs = await r.json();
    if (!r.ok) throw new Error(eqs.erreur || 'erreur ' + r.status);
    if (!eqs.length) { $('equipes').innerHTML = '<p class="note">Aucune équipe engagée pour ce club sur le site FFE.</p>'; return ''; }
    const groupes = new Map();
    for (const q of eqs) (groupes.get(q.groupe) ?? groupes.set(q.groupe, []).get(q.groupe)).push(q);
    const adultes = liste('groupes'), jeunes = liste('groupesJeunes');
    // Club nouveau (aucun de ses groupes n'est suivi) : tout est proposé, en jeunes si la compétition le dit
    const nouveau = ![...groupes.keys()].some((g) => adultes.includes(g) || jeunes.includes(g));
    const choix = (g, qs) => (jeunes.includes(g) ? 'jeunes' : adultes.includes(g) ? 'adultes' : !nouveau ? '' : /jeune/i.test(qs[0].competition + ' ' + qs[0].division) ? 'jeunes' : 'adultes');
    $('equipes').innerHTML = `<table>${[...groupes].map(([g, qs]) => `<tr><td>${qs.map((q) => esc(q.nom)).join(', ')}<br>
      <small>${esc(qs[0].competition)} · ${esc(qs[0].division)} · ${esc(qs[0].groupeNom)} · groupe ${g}</small></td>
      <td><select data-g="${g}">${[['', 'Non suivi'], ['adultes', 'Adultes'], ['jeunes', 'Jeunes']].map(([v, t]) => `<option value="${v}" ${choix(g, qs) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></td></tr>`).join('')}</table>`;
    reporter();
    // Nom des équipes : leur début commun, sans le numéro ou la lettre final (« Domloup 3 » → « Domloup »)
    const base = eqs.map((q) => q.nom.replace(/\s+(\d+|[A-Z])$/, '')).reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); }).trim();
    if (base && !eqs.every((q) => q.nom.startsWith($('nom').value))) $('nom').value = base;
    return `${eqs.length} équipes trouvées dans ${groupes.size} groupes : choisissez ceux à suivre, puis enregistrez.`;
  });
};
function reporter() {
  const sel = [...document.querySelectorAll('#equipes select')];
  const garder = (id, v) => [...liste(id).filter((g) => !sel.some((s) => +s.dataset.g === g)), ...sel.filter((s) => s.value === v).map((s) => +s.dataset.g)].join(', ');
  $('groupes').value = garder('groupes', 'adultes');
  $('groupesJeunes').value = garder('groupesJeunes', 'jeunes');
}
$('equipes').onchange = reporter;

$('reglages').onsubmit = (e) => {
  e.preventDefault();
  const o = {
    saison: $('saison').value.trim(), appli: $('appli').value,
    club: { ref: +$('ref').value, nom: $('nom').value, titre: $('titre').value, nomComplet: $('nomComplet').value, logo: $('logo').value },
    groupes: liste('groupes'), groupesJeunes: liste('groupesJeunes'), echiquiers: +$('echiquiers').value,
    couleurs: { entete: $('entete').value, accent: $('accent').value, bouton: $('bouton').value },
  };
  action(e.submitter, 'reglages-etat', 'Enregistrement…', async () => {
    remplir((await api('config', { method: 'POST', body: o })).reglages, true);
    cron();
    return "Réglages enregistrés : ils s'appliquent à la prochaine ouverture de l'appli.";
  });
};
$('defaut').onclick = (e) => action(e.target, 'reglages-etat', 'Retour aux valeurs de config.js…', async () => {
  remplir((await api('config', { method: 'DELETE' })).reglages, false);
  cron();
  return 'Réglages de config.js rétablis.';
});

if (mdp) charger().catch((err) => deconnecter(err.message));
else deconnecter();
