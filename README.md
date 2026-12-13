# Compétitions équipes FFE

Appli mobile pour les capitaines d'équipes d'échecs : consulter les résultats interclubs de son club et envoyer rapidement les feuilles de match, sans attendre le site de la FFE (echecs.asso.fr), très lent les soirs de match.

Le projet a été écrit pour l'Échiquier Domloupéen, mais **n'importe quel club peut l'utiliser**.

> [!TIP]
> **Votre club aussi peut avoir son appli, gratuitement et sans programmer.**
> Une fois l'appli déployée sur un compte Cloudflare gratuit (quatre commandes à copier), tout se règle en ligne depuis la page d'administration :
> numéro FFE du club, groupes suivis (retrouvés automatiquement sur la fiche du club), saison, nom, logo et couleurs.
> Aucun fichier à modifier, ni pour l'installation ni à chaque rentrée.
>
> 👉 [Mettre l'appli en place pour votre club](#mettre-lappli-en-place-pour-votre-club)

> Projet indépendant, sans lien avec la Fédération Française des Échecs. Il lit les pages publiques du site fédéral et remplit le formulaire de saisie à la place du capitaine, avec ses propres identifiants.

## Ce que fait l'appli

- **Résultats** : classement et calendrier de chaque équipe du club, vue de toutes les équipes pour une ronde, détail des parties d'une ronde jouée.
- **Feuille de match** : saisie hors ligne des joueurs, résultats, capitaines et arbitre, avec les joueurs de chaque équipe proposés d'office et une recherche par nom ou code FFE.
- **Sélection des joueurs** : choix des joueurs de l'équipe avant le match et impression (PDF) de la feuille de match papier, sans identifiants.
- **Envoi à la FFE** : l'appli remplit le formulaire fédéral étape par étape. Un bouton « Validation de la saisie » va jusqu'au bout sans rien enregistrer ; l'envoi réel demande une confirmation.
- **Administration** (`/admin`, lien en bas de page, protégée par mot de passe) : tous les réglages du club modifiables en ligne.

Les identifiants FFE du capitaine sont demandés à chaque ouverture et ne sont jamais conservés, ni sur le téléphone ni sur le relais.

## État du projet

- **L'appli est fonctionnelle** : elle a été utilisée un jour d'interclubs, de la saisie de la feuille de match jusqu'à son envoi au site FFE.
- L'affichage des résultats, la sélection des joueurs, l'impression de la feuille papier et la validation de la saisie sont utilisés en conditions réelles, pour les équipes adultes comme pour les équipes de jeunes.
- Le site FFE reste le recours si un envoi échoue (site indisponible, formulaire modifié).
- Seul le barème « Adulte » est géré (seules les victoires comptent dans le score du match). Les barèmes « Criterium » et « Jeune » ne le sont pas : l'appli refuse alors l'envoi.

## Fonctionnement

Le projet tient en deux parties, sans framework ni étape de construction :

- `public/` : l'appli (PWA en JavaScript simple), installable sur l'écran d'accueil du téléphone.
- `src/worker.js` : un relais hébergé sur Cloudflare Workers. Il lit les pages FFE, en garde une copie et renvoie des données légères au téléphone. C'est aussi lui qui transmet la feuille de match au site FFE.

Le relais recharge toutes ses copies chaque lundi matin. Le détail est décrit dans [CACHE.md](CACHE.md).

## Mettre l'appli en place pour votre club

Comptez une vingtaine de minutes. Il faut [Node.js](https://nodejs.org) sur un ordinateur et un compte [Cloudflare](https://dash.cloudflare.com/sign-up) : l'offre gratuite suffit largement pour un club.

### 1. Récupérer le code

```sh
git clone https://github.com/cremaudu/competitions-equipes-ffe.git
cd competitions-equipes-ffe
npm install
```

Sans git : bouton **Code › Download ZIP** en haut de cette page, puis décompresser.

Dans `wrangler.jsonc`, **supprimez `"id": "…"`** de la ligne `kv_namespaces` (c'est l'espace de stockage de l'Échiquier Domloupéen) : Cloudflare en créera un pour vous au premier déploiement. C'est la seule modification de fichier nécessaire.

### 2. Déployer

```sh
npx wrangler login              # ouvre le navigateur pour se connecter à Cloudflare
npx wrangler deploy             # affiche l'adresse de l'appli
npx wrangler secret put ADMIN_MDP   # mot de passe de la page d'administration, à choisir
```

L'adresse est du type `https://competitions-equipes-ffe.<votre-compte>.workers.dev`. Le mot de passe est gardé par Cloudflare, jamais dans les fichiers du projet.

### 3. Régler l'appli en ligne

Ouvrez l'appli, puis le lien **Administration** en bas de page (ou directement `…/admin`), et entrez le mot de passe :

1. **Numéro FFE du club** : le nombre après `ClubRef=` ou `Ref=` dans l'adresse de la fiche du club sur echecs.asso.fr (`FicheClub.aspx?Ref=…` ou `ListeEquipes.aspx?ClubRef=…`).
2. **Chercher les équipes du club sur le site FFE** : l'appli liste les équipes engagées et leurs groupes. Choisissez pour chaque groupe « Adultes », « Jeunes » ou « Non suivi » ; le nom des équipes est proposé d'office.
3. **Saison**, **nom de l'appli**, **logo** (adresse `https://…` d'une image, par exemple celle du site du club) et **couleurs** du bandeau, de l'accent et des boutons.
4. **Enregistrer**. Les réglages s'appliquent à la prochaine ouverture de l'appli.

Il ne reste qu'à envoyer l'adresse aux capitaines, qui peuvent l'installer sur l'écran d'accueil de leur téléphone (menu du navigateur › « Ajouter à l'écran d'accueil »).

Les équipes, leurs identifiants FFE, les adversaires et le nombre d'échiquiers de chaque groupe sont ensuite déduits des pages FFE.

### Pour aller plus loin

- **Valeurs par défaut** : `public/config.js` contient les réglages utilisés tant que rien n'est enregistré dans la page d'administration (ceux de l'Échiquier Domloupéen). Le bouton « Revenir à config.js » de la page d'administration y revient.
- **Icône** de l'appli installée : `public/icon.svg`, à remplacer si vous le souhaitez, puis `npx wrangler deploy`.
- **Adresse** : elle commence par le nom du déploiement (`name` dans `wrangler.jsonc`).
- **Travailler en local** : `node dev.mjs` (<http://localhost:8787>). Le mot de passe de la page d'administration se met alors dans un fichier `.dev.vars` (ignoré par git) : `ADMIN_MDP=…`.

## Réglages

Modifiables dans la page d'administration ; ceux de `public/config.js` servent de valeurs par défaut.

| Réglage | Rôle |
| --- | --- |
| `saison` | saison en cours, à changer chaque rentrée |
| `appli` | nom de l'appli (titre et nom une fois installée) |
| `club.nom` | début du nom des équipes dans les classements FFE (« Domloup » pour « Domloup 3 ») |
| `club.titre` | titre de l'en-tête (par défaut : `club.nom`) |
| `club.nomComplet` | nom complet du club |
| `club.ref` | numéro du club à la FFE |
| `club.logo` | image de l'en-tête : adresse `https://…`, ou fichier déposé dans `public/` |
| `couleurs` | bandeau du haut, couleur d'accent, boutons |
| `groupes` | numéros des groupes où jouent les équipes adultes du club |
| `groupesJeunes` | numéros des groupes des équipes de jeunes, affichés à part |
| `echiquiers` | nombre d'échiquiers tant que celui du groupe n'a pas été lu sur le site FFE |

## Changement de saison

La FFE réattribue les numéros de groupe chaque saison. À la rentrée, dans la page d'administration : changer la saison, cliquer sur « Chercher les équipes du club sur le site FFE », choisir les nouveaux groupes et enregistrer. Les anciennes copies sont alors ignorées par le relais et effacées des téléphones.

## Limites connues

- Le site FFE met jusqu'à 30 secondes par page : le premier affichage d'une page jamais lue est lent, et un envoi de feuille prend 4 à 5 minutes.
- L'appli lit le site FFE en analysant ses pages : une refonte du site fédéral la casserait.
- Un joueur qui dispute son premier match n'apparaît dans la liste de son équipe que le lundi suivant ; la recherche permet de le saisir d'ici là.
- L'envoi est bloqué tant que les deux capitaines ne sont pas renseignés. L'arbitre est facultatif (certaines divisions acceptent un arbitre sans titre FFE) ; sans arbitre FFE, le commentaire devient obligatoire pour indiquer qui a arbitré.
