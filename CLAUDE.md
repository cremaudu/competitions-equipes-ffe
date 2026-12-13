# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projet

Application web mobile (PWA) pour les capitaines d'équipes d'échecs d'un club : consulter les résultats des équipes du club, préparer la feuille de match (PV) et l'envoyer au site de la FFE (echecs.asso.fr), très lent les soirs de match. Écrite pour l'Échiquier Domloupéen, elle doit rester utilisable par n'importe quel club : tout ce qui est propre au club vit dans les réglages (valeurs par défaut dans `public/config.js`, modifiables en ligne depuis la page `/admin`), rien en dur ailleurs. L'interface et les échanges avec l'utilisateur sont en français.

## Commandes

- `node dev.mjs [port]` — serveur local (sert `public/` et exécute le worker dans Node). À préférer en local : `wrangler dev` démarre mais ses requêtes sortantes vers la FFE échouent sur ce poste (« internal error »).
- `npx wrangler deploy` — déploiement Cloudflare Workers (après `npx wrangler login`). Projet renommé le 2 décembre 2026 (ex-`pv-ffe`) : le worker `pv-ffe` ne fait plus que rediriger (301) vers `competitions-equipes-ffe.domloup.workers.dev` (code hors dépôt, sans cron) ; l'espace KV garde son nom d'origine `pv-ffe-cache`.
- `node --check public/app.js` puis `node --check src/worker.js` — vérification de syntaxe. Il n'y a ni tests ni linter.

## Architecture

- `src/worker.js` — relais Cloudflare Worker. Lit les pages publiques FFE, les analyse par expressions régulières et renvoie du JSON :
  - `/api/groupe/:id` → calendrier + classement (`Equipes.aspx?Groupe=`), le classement donne le `clubRef` de chaque équipe ;
  - `/api/groupe/:id/ronde/:n` → détail des parties d'une ronde (postback public `LinkCmdRonde` sur la page du groupe) ;
  - `/api/groupe/:id/papier` → de quoi imprimer la feuille papier : feuille vierge du groupe (`EquipesPV.aspx?Lire=1&Ref=` : compétition, adresse de renvoi) + calendrier (`EquipesCalendrier.aspx?Ref=` : date et lieu de chaque match) + nombre d'échiquiers, compté sur la première ronde jouée (hors lignes vides, que la FFE ajoute en fin de match) ; à défaut celui de la feuille vierge (toujours 8 en Interclubs ; forcé à 6 en « Nationale 4 ») ;
  - `/api/equipe/:id/joueurs` → joueurs ayant déjà joué (`ListeJoueurs.aspx?Action=EQUIPE`), **sans** code FFE ;
  - `/api/club/:ref/equipes` → équipes d'un club avec leur id d'équipe et leur groupe (`ListeEquipes.aspx?ClubRef=`) ; sert à retrouver l'id d'une équipe (la sienne ou l'adversaire) à partir du `clubRef` du classement ;
  - `/api/recherche?action=j1|jr|ar&club=&q=` → `AutoComplete.ashx` de la FFE (public, rapide). `j1` = joueur (`CODE - NOM Prénom Elo`), `jr` = capitaine, `ar` = arbitre (sans `club`) ;
  - `POST /api/connexion` `{login, password}` → tente la connexion sur `Connect.aspx` et renvoie `{ok}` (succès = redirection ou absence du champ mot de passe ; confirmé avec de vrais identifiants, bons et mauvais) ;
  - `GET /manifest.webmanifest` → manifeste PWA généré à partir des réglages (nom de l'appli, couleur) ;
  - `GET /api/config.js` → réglages en vigueur (`window.CONFIG`, plus `window.CONFIG_RELAIS = true`), chargé par `index.html` après `config.js` ;
  - `/api/admin/*` (page `public/admin.html`, `admin.js`, lien en pied de l'appli) : mot de passe dans le secret Cloudflare `ADMIN_MDP` (`npx wrangler secret put ADMIN_MDP` ; en local `.dev.vars`, ignoré par git — ne jamais l'écrire dans un fichier suivi), envoyé en `Authorization: Bearer`. `GET etat`, `POST config` (champs vérifiés par `valider()`), `DELETE config` (retour à `config.js`). La page propose les groupes d'après `/api/club/:ref/equipes`.
- Réglages : saison, nom de l'appli, club (`nom`, `titre`, `nomComplet`, `ref`, `logo`), couleurs, groupes suivis (`groupes` pour les adultes, `groupesJeunes`), `echiquiers` ; équipes, ids et adversaires sont déduits des pages FFE. Valeurs par défaut dans `public/config.js`, lu par le worker par expressions régulières (`base()`, d'où des clés au nom unique, en début de ligne, et des valeurs littérales simples), remplacées par celles de `/admin` (clé KV `reglages`, **hors** préfixe de saison ; fusion dans `reglages()`). `app.js` prend `window.CONFIG` (réglages du relais) et le garde dans `localStorage` (clé `reglages`, hors saison, jamais effacée) : hors ligne, `api/config.js` ne se charge pas et l'appli reprend cette copie, sans quoi une saison changée en ligne effacerait les données du téléphone.
- `public/` — interface sans framework ni build. `app.js` applique titre, en-tête et couleurs au démarrage et contient les vues Résultats (par équipe ou compilation par ronde), Connexion capitaine et Feuille de match.
- « Sélectionner les joueurs » (accueil de la feuille de match, sans identifiants) : `vueSelection()` dans `app.js`, clé `selection:<idEquipe>:<ronde>` ; « Imprimer » produit un PDF A4 paysage avec `public/pdf.js` (modèle `EquipesPV.aspx`, sans dépendance), une ligne par échiquier, seuls les joueurs du club sont remplis.
- Nombre d'échiquiers : lu dans `/api/groupe/:id/papier` et appliqué une fois à chaque feuille (`ajusterEchiquiers()`, marque `f.ajuste`) ; `echiquiers` de `config.js` ne sert que de secours.
- Catégories (`CATS` dans `app.js`) : adultes et jeunes ne sont jamais mélangés (des équipes portent le même nom). Résultats : sélecteur, un choix `sel`/`sel-jeunes` par catégorie, chargement de la seule catégorie affichée. Feuille de match : `optgroup` par catégorie, adultes d'abord. Une équipe s'identifie par son id FFE ou nom + groupe, jamais par son nom seul.
- La session capitaine (équipe + identifiants FFE) vit en mémoire uniquement, jamais dans `localStorage`.
- Cache : `localStorage` côté téléphone (`c:<chemin>` pour les données, `feuille:<idEquipe>:<ronde>` pour les feuilles, `selection:…` pour les sélections de joueurs) ; affichage immédiat depuis le cache puis rafraîchissement. Côté relais, chaque page FFE est copiée dans KV (`env.CACHE`, clés `p:<chemin FFE>` et `r:<groupe>:<ronde>`) et servie telle quelle avec son âge (`X-Age`) ; l'appli redemande `?fresh` quand la copie d'un groupe dépasse 10 min. Fiches clubs et listes de joueurs ne sont jamais relues à la demande de l'appli : seulement le lundi (ou si le relais n'en a aucune copie).
- Tâche planifiée (`scheduled` → `recharger()`), le lundi de 02h00 à 06h55 UTC toutes les 5 min : file d'attente dans KV (`cron:etat`), 4 pages par passage — fiche club, groupes, puis clubs adverses, feuilles vierges et calendriers, listes de joueurs et détails des rondes jouées. `GET /api/cron` en donne l'état. En local, `GET /api/dev-cron` exécute un passage (faux KV en mémoire dans `dev.mjs`).
- Score du match : repris de `inc_equipe.js` de la FFE — seules les victoires (forfaits compris) comptent, une nulle vaut 0 (sauf règles « Criterium », « Jeune » et « Jeune4 », non gérées ; « Adulte8 », celle des Nationales, se calcule comme « Adulte »).

## Changement de saison

Les numéros de groupe FFE sont réattribués chaque saison. Toutes les copies sont donc rangées sous la `saison` des réglages : préfixe `<saison>:` des clés KV (`parSaison()` dans le worker) et `<saison>|` des clés `localStorage` (les clés d'une autre saison sont effacées au démarrage de l'appli). À la rentrée : changer `saison`, `groupes` et `groupesJeunes` dans la page `/admin` (pas de redéploiement). Le reste (équipes, ids, adversaires) est déduit des pages FFE à partir de `club.ref`.

## Particularités du site FFE

- Chaque page ASP.NET met ~30 s ; charger les groupes un par un, jamais en parallèle.
- `AutoComplete.ashx` ne cherche que sur le **début du nom de famille** ou le code FFE (« PIHAN Daniel » ne renvoie rien, « PIHAN » oui).
- Formulaire `SaisiePV.aspx` (authentifié, postbacks ASP.NET avec `__VIEWSTATE`), champs préfixés `ctl00$ContentPlaceHolderMain$` :
  `SelectCompetition` → `SelectDivision` → `SelectGroupe` (postback à chaque sélection), `DropDownEquipeBlanc/Noir` (postback), `DropPtsBl/Nr$DropDownDecimal`, `DropPtsMatchBl/Nr$DropDownNumeric`, `RepeaterBoards$ctl00..ctl04$TextNrFFEBl | DropDownResult | TextNrFFENr`, `TextClubBlId/NrId`, `TextCapitaineBl/Nr`, `TextArbitre`, `TextCommentaire`, liens `LinkCmdSave` / `LinkCmdUndo`.
  Valeurs de `DropDownResult` : `None, Nulle, GainBlanc, GainNoir, DoubleDefaite, GainBlancForfait, GainNoirForfait, NonAttribue, Ajourne` (l'appli ne propose que les gains, la nulle et les gains par forfait).
- « Blanc » = l'équipe de **gauche** (`f.gauche`), celle qui a les Blancs au 1er échiquier ; `GainBlanc` = gain du joueur de gauche quel que soit l'échiquier. À l'écran, les deux joueurs d'un échiquier sont l'un sous l'autre : l'interface dit donc « haut » (gauche) et « bas » (droite).

## Règle impérative

Ne **jamais** déclencher `LinkCmdSave` sur `SaisiePV.aspx` pendant le développement ou les tests : une feuille de match partirait au directeur de groupe. L'envoi réel ne doit partir que sur confirmation explicite de l'utilisateur dans l'appli.

## Envoi du PV (étape 3)

- Worker : `POST /api/pv/ouvrir` (connexion + GET `SaisiePV.aspx`) et `POST /api/pv/etape` (un postback ; cibles en liste blanche ; `LinkCmdSave` exige `confirme: true`). Le worker est sans état : le client renvoie à chaque étape le cookie de session et tous les champs du formulaire (`parseForm`).
- Client (`envoyer()` dans `app.js`) : compétition → division → groupe → équipe gauche → équipe droite (un postback chacun, ~30 s), contrôle du nombre d'échiquiers (le formulaire N4 a 8 lignes pour 6 échiquiers : les lignes en trop partent vides, `None`, si la feuille a bien le nombre d'échiquiers du groupe) et du barème (`CalculerPoints(n,'Adulte')` lu dans la page), puis soit arrêt (« Validation de la saisie »), soit postback `LinkCmdSave`. L'enregistrement n'est jamais retenté automatiquement.
- Champs joueurs/capitaines/arbitre : on envoie la ligne complète de l'autocomplétion (`CODE - NOM Prénom Elo`). Points : `DropPtsBl/Nr` = nombre de victoires (`"2.0"`), `DropPtsMatch` = 3 victoire / 2 nul / 1 défaite.
- Envoi bloqué (`manques()`) tant qu'il manque un résultat, un code FFE, un capitaine, ou un commentaire quand aucun arbitre FFE n'est choisi (l'arbitre est facultatif : certaines divisions acceptent un arbitre sans titre, nommé alors dans le commentaire) ; le commentaire n'est plus exigé dans un groupe dont le formulaire n'a pas `TextCommentaire` (groupes de jeunes d'office, constaté en Nationale III et Départementale Jeunes ; pour les autres, mémorisé à chaque ouverture, clé `sansCommentaire:<groupe>`), et l'envoi s'arrête une fois pour en prévenir si un commentaire a été saisi ; « Validation de la saisie » reste possible.
- Testé un jour d'interclubs, application déclarée fonctionnelle. Points à regarder en premier si un envoi échoue : format attendu par le serveur pour les champs texte, et texte de confirmation après enregistrement (`confirme()` cherche « modifications ont été enregistrées » hors des consignes du formulaire, qui citent cette phrase).

## État d'avancement

Étapes 1 à 3 écrites ; « Validation de la saisie » validée sur le site FFE, y compris pour les deux groupes de jeunes (25 novembre 2026). Application testée un jour d'interclubs et déclarée fonctionnelle par l'utilisateur (2 décembre 2026). La recharge planifiée a tourné chez Cloudflare le 15 novembre 2026 (95 pages, aucun échec), mais un dimanche : dans les crons Cloudflare, `1` = dimanche ; d'où `MON` dans `wrangler.jsonc`.
