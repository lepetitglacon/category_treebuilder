# Category Tree Builder

Build and manage your TYPO3 category tree (`sys_category`) from a single backend module.

![Backend module](./Documentation/readme/backend-module.jpg)

> **Version 4 targets TYPO3 14.3 LTS only.** For TYPO3 12/13 use the 3.x versions (branch `typo3v13`).

## Features

- Whole category tree at a glance, filter with highlighted matches, expanded state remembered
- **Drag & drop** to move a category (before / inside / after another one), sibling order is saved
- Inline rename (double-click or <kbd>F2</kbd>), keyboard navigation, context menu
- Create categories inside / after another one, without leaving the tree
- **Plain-text import**: paste an indented list (tabs or spaces) with a live preview and per-line errors
- **Plain-text export** of the whole tree or of a branch (same format as the import)
- Hide / show categories, open the regular TYPO3 form for the other fields
- Delete a category with its whole subtree, with **undo**
- Storage folder selector
- Dev tools in Development context: generate fake categories (requires `fakerphp/faker`), delete all (admins)

Every change goes through the TYPO3 **DataHandler**: user permissions, record history, workspaces and sorting are respected.

## Installation

```bash
composer require petitglacon/category-treebuilder
```

The module is in **Administration › Category Builder**. Non-admin users need access to the module and modify rights on the `sys_category` table.

### Extension configuration

| Setting | Default | |
|---|---|---|
| `defaultStoragePid` | `0` | Folder used for new top-level categories when "All folders" is selected |
| `importIndentSpaces` | `4` | Number of spaces that count as one level in the text importer (a tab always counts as one) |

### Text format (import / export)

```
Products
	Furniture
		Chairs
		Tables
	Lighting
News
```

One category per line, one tab (or `importIndentSpaces` spaces) per level. Empty lines are ignored.

## Upgrading from 3.x

- Categories created by 3.x all have `sorting = 0`. The first time you insert or move a category among such siblings,
  they are renumbered in their current order (alphabetical), through DataHandler.
- The `pid` TCA override and the TypoScript module configuration are gone.

## Development

Requirements: PHP 8.2+, Composer, Node 20+.

```bash
composer install           # dev dependencies in .Build/
composer test:unit
composer test:functional   # SQLite by default, no database server needed
composer phpstan

npm install
npm run watch              # compiles Resources/Private/TypeScript -> Resources/Public/JavaScript
```

The backend UI is made of [Lit](https://lit.dev) web components written in TypeScript. There is no bundler:
`lit` and the `@typo3/*` modules are resolved at runtime by the TYPO3 backend import map, so nothing is shipped
besides our own ES modules. The compiled JavaScript is committed, the extension does not need Node in production.

| Path | Role |
|---|---|
| `Classes/Service/CategoryTreeReader.php` | Loads categories (QueryBuilder, workspace overlay) and builds the tree |
| `Classes/Service/CategoryWriter.php` | All writes, through DataHandler |
| `Classes/Service/TextTreeParser.php` | Plain-text format (mirrored in `text-tree.ts` for the live preview) |
| `Classes/Controller/TreeApiController.php` | JSON API (`Configuration/Backend/AjaxRoutes.php`) |
| `Resources/Private/TypeScript/` | `<ctb-app>`, `<ctb-tree>`, `<ctb-context-menu>`, `<ctb-text-import>` |

## Links

- [TER](https://extensions.typo3.org/extension/category_treebuilder)
- Issues and feature requests: GitHub issues
