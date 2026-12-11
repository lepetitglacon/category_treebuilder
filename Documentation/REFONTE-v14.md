# Refonte category_treebuilder — TYPO3 v14, Lit + DataHandler

> **État (2026-12-11) : étapes 1 à 8 réalisées** sur la branche `feature/v14-lit-datahandler` (non commitée).
> Écarts par rapport au plan :
> - Métadonnées dans `composer.json` (`extra.typo3/cms.version`, `Package.providesPackages`) : TYPO3 14.3 ignore alors `ext_emconf.php`, conservé uniquement pour TER / Tailor (versions à garder synchronisées, vérifié par `Build/Scripts/build-ter.sh`).
> - Les lignes de l'arbre sont rendues par `<ctb-tree>` directement (pas de composant `<ctb-node>` par ligne : plus simple, plus rapide).
> - Ajout de `normalizeSorting()` dans le writer : les catégories créées par la v3 ont toutes `sorting = 0`.
> - Les boutons du docheader passent par `ComponentFactory` (`ButtonBar::make*()` est déprécié en v14) ; le core fournit déjà « Recharger ».
> - Création d'une catégorie : ligne brouillon dans l'arbre, l'enregistrement n'est créé qu'une fois le titre validé.
> - Suppression : bouton « Annuler » dans la notification (commande DataHandler `undelete`).
> Non testé : workspaces (EXT:workspaces non installé), utilisateur non-admin, gros arbres (> 5 000 catégories).

Objectif : remplacer l'app Vue compilée (Vue 3, radix-vue, vuedraggable, vue-toast) et la
persistance Extbase par des web components Lit qui s'appuient sur le back-office TYPO3, et une API
JSON qui écrit uniquement via DataHandler.

Cible : TYPO3 `^14.3`, PHP `^8.2`. On ne garde pas la compatibilité v12/v13 sur la branche principale :
la v3.x reste la version v12/v13 (branche `typo3v13` à créer à partir de `master` avant la refonte).

---

## 1. Inventaire fonctionnel (à conserver)

| Fonction actuelle | Où aujourd'hui | Devient |
|---|---|---|
| Afficher l'arbre complet (racine virtuelle) | `TreeBuilder::buildFrontendTree`, `CategoryTree.vue` | `GET tree` + `<ctb-tree>` |
| Plier / déplier les nœuds | `CollapsibleChild.vue`, `useCollapsibleRefs` | état local du composant, mémorisé en `localStorage` |
| Glisser-déposer (changer de parent) | `vuedraggable` → `update` | DnD HTML5 natif → `POST move` (parent **et** position) |
| Modifier le titre | `UpdatePopin.vue` (dialog radix) | édition inline (double-clic / F2) → `POST update` |
| Nouvelle catégorie dedans / après | menu contextuel + popin | menu contextuel + édition inline → `POST create` |
| Import texte (tabulations = profondeur), dedans / après | `ImportFromText.vue` (407 l.) | `<ctb-text-import>` dans une `Modal` TYPO3 → `POST import` |
| Générer N fausses catégories (global / dans un nœud) | `generateFakeDataAction` | `POST generate` (gardé, **mode Development uniquement**) |
| Supprimer une catégorie | menu contextuel + `Modal.confirm` | idem → `POST delete` (récursif, voir 3.3) |
| Tout supprimer | bouton « Danger zone » | idem → `POST delete-all` (admin uniquement) |
| Toasts | vue-toast-notification | `@typo3/backend/notification.js` |
| Icônes TYPO3 | `useT3Icons` + `T3Icon.vue` | `<typo3-backend-icon identifier="…">` du core |

Nouveautés rendues possibles par la refonte :
- **Tri** des catégories entre sœurs (TODO actuel de `updateAction`).
- Historique / annulation, droits utilisateur, workspaces — fournis par DataHandler.
- Recherche / filtre dans l'arbre (le `filterBySearch` actuel est vide).
- Bouton « éditer dans le formulaire TYPO3 » (FormEngine) pour les champs autres que le titre.
- Export texte (format identique à l'import) — `export` existe déjà dans `Modules.php` mais n'est pas implémenté.

---

## 2. Architecture cible

```
Classes/
  Controller/
    ModuleController.php        # #[AsController] — rend la page du module (ModuleTemplate)
    TreeApiController.php       # #[AsController] — routes AJAX JSON, PSR-7 pur
  Service/
    CategoryTreeReader.php      # lecture : QueryBuilder → arbre (pas d'Extbase)
    CategoryWriter.php          # écriture : DataHandler uniquement
    TextTreeParser.php          # texte tabulé → structure (pur, testable unitairement)
    FakeCategoryGenerator.php   # faker → structure, écrit via CategoryWriter
  Http/
    JsonResult.php              # {ok, message, data} + code HTTP
Configuration/
  Backend/Modules.php           # parent 'admin' (alias v14 de 'tools'), routes sans Extbase
  Backend/AjaxRoutes.php
  JavaScriptModules.php         # '@petitglacon/category-treebuilder/' => Public/JavaScript/
  Services.yaml
Resources/
  Private/TypeScript/           # sources TS
    category-tree-app.ts        # <ctb-app>   : layout, barre d'actions, état global
    category-tree.ts            # <ctb-tree>  : rendu récursif, clavier, DnD
    category-node.ts            # <ctb-node>  : une ligne (icône, titre, édition inline)
    text-import.ts              # <ctb-text-import>
    api.ts                      # client typé au-dessus de AjaxRequest
    types.ts                    # CategoryNode, ApiResult…
    typo3.d.ts                  # déclarations minimales des modules @typo3/* utilisés
  Public/JavaScript/            # sortie compilée (ES modules, commitée — pas de build en prod)
  Private/Templates/Module/Index.html   # <ctb-app></ctb-app> + données initiales
```

À supprimer à la fin : `Resources/Private/JavaScript/vue/`, `Resources/Public/dist/`,
`Classes/Domain/` (modèle + repository Extbase), `Configuration/Extbase/`, `Classes/Builder/`,
`Classes/Enum/ToastStatus.php`, `Classes/Utility/AjaxResponseUtility.php`, `Configuration/TypoScript/`
(vérifier qu'il n'y a rien d'utile dedans), dépendance Composer `fakerphp/faker` → `require-dev`
ou `suggest` (voir 3.4).

### Pourquoi pas Extbase
- Extbase ne gère ni le tri (`sorting`), ni l'historique, ni les droits par table/champ, ni les workspaces.
- `sys_category` est `versioningWS => true` et traduisible : écrire en direct casse ces deux aspects.
- Le module n'a pas besoin du MVC Extbase : une page + une API JSON suffisent.

---

## 3. Backend PHP

### 3.1 Module
- `Modules.php` : `parent => 'admin'`, `access => 'user'`, `routes` → `ModuleController::index`
  (plus de `controllerActions` / `extensionName`).
- `ModuleController` : `ModuleTemplateFactory`, `PageRenderer::loadJavaScriptModule('@petitglacon/category-treebuilder/category-tree-app.js')`,
  boutons de docheader (Recharger, Import texte, Export), passe la config initiale en attribut JSON
  (`data-config` : uid de stockage par défaut, mode Development, droits de l'utilisateur sur `sys_category`).
- **Dossier de stockage** : aujourd'hui `pid` part de 0 par défaut. Ajouter un réglage d'extension
  (`ext_conf_template.txt` → `defaultStoragePid`) + sélecteur dans le module. Les nouvelles catégories
  héritent du `pid` de leur parent, sinon du `defaultStoragePid`.

### 3.2 Lecture — `CategoryTreeReader`
- Une seule requête QueryBuilder sur `sys_category` : `uid, pid, parent, title, sorting, hidden`,
  restrictions standard (deleted ; **pas** `HiddenRestriction` → afficher les masquées grisées),
  langue par défaut uniquement (`sys_language_uid IN (0, -1)`), overlay workspace via
  `BackendUtility::workspaceOL` si un workspace est actif.
- Construction de l'arbre en O(n) : `childrenByParent[parent][] = row` puis récursion avec
  détection de cycles (logique déjà écrite dans `TreeBuilder::createTreeNode`, à reprendre).
- Tri : `ORDER BY sorting, title`.
- Les catégories dont le parent n'existe plus (supprimé) sont rattachées à la racine et marquées `orphan: true`.

### 3.3 Écriture — `CategoryWriter` (DataHandler uniquement)
Toutes les méthodes construisent `$data` / `$cmd`, appellent `start()` + `process_datamap()` /
`process_cmdmap()` et renvoient `$dataHandler->errorLog` en cas d'échec.

| Action | DataHandler |
|---|---|
| create (dedans / après) | `data[sys_category][NEW1] = [pid, title, parent]` ; pour « après X » : `pid = -X` (DataHandler place l'enregistrement juste après X et lui donne le même pid) puis forcer `parent` = parent de X |
| update titre | `data[sys_category][uid] = [title]` |
| move | 1) `data[sys_category][uid][parent] = nouveauParent` ; 2) position : `cmd[sys_category][uid][move] = -uidSœurPrécédente`, ou `= pid` (premier enfant) |
| delete | `cmd[sys_category][uid][delete] = 1` pour le nœud **et tous ses descendants** (calculés par le reader), sinon les enfants deviennent orphelins. Confirmation côté UI avec le nombre de descendants |
| delete-all | idem sur tous les uid ; réservé aux admins (`$GLOBALS['BE_USER']->isAdmin()`) |
| import texte | un seul datamap avec des `NEWx` chaînés (`parent => 'NEW3'`) : DataHandler résout les ids temporaires → **une seule requête, atomicité correcte, historique groupé** |
| generate | même mécanisme que l'import |

Point à vérifier en implémentant : quand `move` change le `pid` (sœur stockée dans un autre dossier),
c'est attendu — la catégorie suit le dossier de ses sœurs.

### 3.4 API — `AjaxRoutes.php` + `TreeApiController`
Toutes en JSON, corps JSON (`application/json`), réponse `{ok: bool, message: string, data: mixed}`,
codes HTTP réels (400 validation, 403 droits, 500 erreur DataHandler) au lieu de 200 + `status`.

| Route | Méthode | Corps |
|---|---|---|
| `ctb_tree` | GET | `?storagePid=` (optionnel) |
| `ctb_create` | POST | `{title, parent, after?, pid?}` |
| `ctb_update` | POST | `{uid, title}` |
| `ctb_move` | POST | `{uid, parent, after?}` (`after` = uid de la sœur précédente, absent = en premier) |
| `ctb_delete` | POST | `{uid}` → supprime le sous-arbre |
| `ctb_delete_all` | POST | `{}` |
| `ctb_import` | POST | `{text, parent, pid?}` |
| `ctb_export` | GET | `?parent=` → texte tabulé |
| `ctb_generate` | POST | `{parent, count}` — 404 si `Environment::getContext()` n'est pas Development, faker en `suggest` |

Contrôles : droits `tables_modify` sur `sys_category` (DataHandler le refait, mais on renvoie un 403 propre),
validation des entrées (titre non vide, ≤ 255, `count` ≤ 500).

### 3.5 `TextTreeParser`
Reprendre `parseTextTree` en le corrigeant :
- reçoit le texte brut (plus de `str_replace('"')` / `'\\n'` littéral : le JSON est décodé proprement),
- profondeur = nombre de `\t` en tête (ou 2/4 espaces, configurable),
- une profondeur qui saute un niveau → erreur avec le numéro de ligne (aujourd'hui : `$parents[$depth]` indéfini),
- lignes vides ignorées (aujourd'hui `break` → tout ce qui suit est perdu),
- sortie : liste `{tempId, title, parentTempId}` → convertie en datamap par `CategoryWriter`.
Fonction pure → tests unitaires.

---

## 4. Front Lit

### 4.1 Outillage
- `package.json` à la racine de l'extension (dev uniquement) : `typescript`, `lit@^3.2` **en devDependency
  pour les types seulement** (la version exécutée est celle du core : lit-html 3.2.0 dans 14.3).
- Compilation : `tsc` (`module: ES2022`, `target: ES2022`, `experimentalDecorators: true`,
  `useDefineForClassFields: false` — requis pour les décorateurs Lit), sortie dans `Resources/Public/JavaScript/`.
  **Pas de bundler** : les imports `lit` et `@typo3/*` sont résolus par l'import map du back-office.
- `npm run watch` pendant le dev ; le JS compilé est commité (l'extension s'installe sans Node).
- `typo3.d.ts` : déclarer seulement ce qu'on utilise (`@typo3/core/ajax/ajax-request.js`,
  `@typo3/backend/notification.js`, `modal.js`, `severity.js`, `action-button/deferred-action.js`).

### 4.2 Composants
- **`<ctb-app>`** : charge l'arbre, détient l'état (`nodes`, `expanded: Set<uid>`, `selected`, `filter`),
  écoute les événements des enfants (`ctb-move`, `ctb-rename`, `ctb-create`, `ctb-delete`), appelle `api.ts`,
  recharge puis notifie. Mises à jour optimistes pour rename/move, rollback si l'API échoue.
- **`<ctb-tree>`** : rendu récursif avec `repeat()` (clé = uid) ; `role="tree"` / `treeitem` / `aria-expanded` ;
  clavier : ↑↓ naviguer, ←→ plier/déplier, F2 renommer, Suppr supprimer, Entrée créer une sœur.
- **`<ctb-node>`** : icône `mimetypes-x-sys_category` (ou `apps-pagetree-folder-root` à la racine),
  titre, état masqué, champ inline en édition.
- **Glisser-déposer natif** : `draggable="true"` sur la ligne ; à `dragover`, calcul de la zone
  (tiers haut = avant, milieu = dedans, tiers bas = après) avec un indicateur ; interdire de déposer
  un nœud dans son propre sous-arbre ; `drop` → `ctb-move {uid, parent, after}`.
- **Menu contextuel** : un `<ctb-context-menu>` maison léger (popover positionné, fermeture Échap /
  clic extérieur) avec les mêmes entrées qu'aujourd'hui. Ne pas brancher le ContextMenu du core
  (`@typo3/backend/context-menu.js`) : il est fait pour les enregistrements avec des providers PHP,
  trop lourd pour ce besoin — à reconsidérer plus tard si on veut les actions standard (« Modifier »,
  « Info ») ; ce serait alors un `ItemProvider` PHP pour `sys_category`.
- **`<ctb-text-import>`** : textarea (Tab insère `\t`), aperçu de l'arbre en direct (parse côté client
  avec la même règle que `TextTreeParser`), erreurs par ligne ; ouvert dans `Modal.advanced({content: element})`.
- Styles : variables CSS du back-office (`--typo3-*` / Bootstrap du core) pour le thème clair/sombre.
  Pas de CSS global : styles dans les composants (`static styles`) ou petite feuille chargée par le module.

---

## 5. Étapes (chacune livrable et testable)

1. **Branche & ménage** — créer `typo3v13` depuis `master` ; sur `master` : `composer.json`
   `typo3/cms-core: ^14.3`, `php: ^8.2`, `ext_emconf` 14.3–14.99, version `4.0.0-dev`.
   *Preuve : `composer validate` OK, l'extension s'installe dans l'env Docker.*
2. **Lecture** — `CategoryTreeReader` + route `ctb_tree` + test fonctionnel (fixtures CSV : arbre
   à 3 niveaux, orphelin, cycle, catégorie masquée, traduction ignorée).
   *Preuve : test vert ; `ctb_tree` renvoie l'arbre attendu dans le navigateur.*
3. **Squelette front** — outillage TS, `ModuleController`, `<ctb-app>` + `<ctb-tree>` en lecture seule
   (plier/déplier, filtre). L'ancien module Vue reste en place en parallèle jusqu'à l'étape 7.
   *Preuve : l'arbre s'affiche dans le nouveau module, thème sombre OK, aucune erreur console.*
4. **Écriture simple** — `CategoryWriter` create / update / delete (sous-arbre) + routes + tests fonctionnels ;
   menu contextuel + édition inline + confirmation de suppression.
   *Preuve : tests verts ; les actions apparaissent dans l'historique de l'enregistrement (module Log / historique).*
5. **Déplacement & tri** — `move` (parent + position) + DnD natif + clavier.
   *Preuve : test fonctionnel sur l'ordre des `sorting` ; impossible de déposer dans son propre sous-arbre.*
6. **Import / export texte / génération** — `TextTreeParser` (tests unitaires : tabulations, saut de
   niveau, lignes vides, espaces), `ctb_import` en un seul datamap, `ctb_export`, `ctb_generate` en Development.
   *Preuve : import de 200 lignes = 1 requête, historique groupé ; aller-retour export → import identique.*
7. **Suppression du legacy** — retirer Vue, `dist/`, Extbase, `TreeBuilder`, `ToastStatus`, `AjaxResponseUtility`,
   anciennes routes ; mettre à jour le README et les captures.
   *Preuve : `grep -r "Extbase\|vue" Classes Configuration` vide ; module complet fonctionnel.*
8. **Qualité** — PHPStan (niveau 6+) + `typo3/testing-framework` (unitaires + fonctionnels) en CI GitHub Actions,
   `tsc --noEmit` en CI ; tests lancés un par un (pas en parallèle).

## 6. Risques / points ouverts
- **Langues** : on n'édite que la langue par défaut. Afficher un badge « N traductions » ? À décider.
- **Workspaces** : DataHandler crée des versions si l'utilisateur est dans un workspace ; le reader doit
  faire l'overlay, sinon l'arbre affiché ne reflète pas les modifications. À tester dans un workspace (EXT:workspaces
  n'est pas installé dans l'env Docker : `composer require typo3/cms-workspaces` pour ce test).
- **Gros arbres** (> 5 000 catégories) : rendu complet acceptable ? Sinon chargement paresseux par niveau
  (`ctb_tree?parent=`) — l'API le permet, à n'activer que si besoin.
- **Types `@typo3/*`** : pas de paquet de types officiel ; nos déclarations manuelles peuvent dériver
  à chaque version majeure — les garder minimales.
- **Faker** en dépendance de prod aujourd'hui : passer en `suggest` + génération désactivée si absent.
