export interface CategoryNode {
  uid: number;
  pid: number;
  parent: number | null;
  title: string;
  hidden: boolean;
  sorting: number;
  orphan: boolean;
  children: CategoryNode[];
}

export interface StorageFolder {
  pid: number;
  title: string;
  count: number;
}

export interface ModuleConfig {
  defaultStoragePid: number;
  storageFolders: StorageFolder[];
  indentSpaces: number;
  canEdit: boolean;
  isAdmin: boolean;
  devTools: boolean;
  fakerAvailable: boolean;
  editUrl: string;
}

export type DropPosition = 'before' | 'inside' | 'after';

/** Events emitted by <ctb-tree>, handled by <ctb-app>. */
export interface TreeEventMap {
  'ctb-select': { uid: number };
  'ctb-rename': { uid: number; title: string };
  'ctb-move': { uid: number; target: number; position: DropPosition };
  'ctb-action': { action: NodeAction; uid: number; x?: number; y?: number };
}

export type NodeAction =
  | 'rename' | 'edit' | 'toggle-hidden' | 'create-child' | 'create-sibling'
  | 'import' | 'export' | 'generate' | 'delete' | 'context-menu';
