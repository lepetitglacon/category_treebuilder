<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Service;

use TYPO3\CMS\Core\DataHandling\DataHandler;
use TYPO3\CMS\Core\Utility\GeneralUtility;

/**
 * Write side: every change goes through DataHandler (permissions, history, workspaces, sorting).
 *
 * Positioning rules (DataHandler semantics):
 *  - pid > 0 / pid = 0  : record goes to the top of that folder
 *  - pid = -X           : record goes right after record X, in X's folder
 * Siblings are expected to live in the same folder; a category moved next to a sibling follows its folder.
 */
final class CategoryWriter
{
    private const TABLE = CategoryTreeReader::TABLE;

    public function __construct(
        private readonly CategoryTreeReader $reader,
        private readonly ExtensionSettings $settings,
    ) {}

    /**
     * Creates a category under $parentUid (0 = top level).
     * $afterUid = sibling to insert after; null = append as last child.
     */
    public function create(string $title, int $parentUid, ?int $afterUid = null, ?int $storagePid = null): int
    {
        $uids = $this->createTree([['title' => $title, 'depth' => 0]], $parentUid, $afterUid, $storagePid);
        return $uids[0];
    }

    /**
     * Creates nested categories in a single DataHandler call (one history entry, temporary NEW ids).
     *
     * @param list<array{title: string, depth: int}> $items flat list in document order, see TextTreeParser
     * @return list<int> uids of the created records, in the same order as $items
     */
    public function createTree(array $items, int $parentUid, ?int $afterUid = null, ?int $storagePid = null): array
    {
        if ($items === []) {
            return [];
        }
        $folderPid = $this->resolveFolderPid($parentUid, $storagePid);
        $this->normalizeSorting($parentUid, $parentUid === 0 ? $folderPid : null);
        $firstPosition = $this->resolveInsertPosition($parentUid, $afterUid, $folderPid);

        $data = [];
        $newIds = [];
        // per depth: id of the parent record (int uid or NEW id) and of the last created sibling
        $parentAtDepth = [0 => $parentUid];
        $lastSiblingAtDepth = [];

        foreach ($items as $index => $item) {
            $depth = $item['depth'];
            $newId = 'NEW' . $index;
            $newIds[] = $newId;

            if ($depth === 0) {
                $position = isset($lastSiblingAtDepth[0]) ? '-' . $lastSiblingAtDepth[0] : $firstPosition;
            } else {
                // first child of a brand-new parent: top of the folder is fine, it has no siblings yet
                $position = isset($lastSiblingAtDepth[$depth]) ? '-' . $lastSiblingAtDepth[$depth] : $folderPid;
            }

            $data[self::TABLE][$newId] = [
                'pid' => $position,
                'title' => $item['title'],
                'parent' => $parentAtDepth[$depth],
            ];

            $lastSiblingAtDepth[$depth] = $newId;
            $parentAtDepth[$depth + 1] = $newId;
            // a new node at this depth closes the deeper branches
            foreach (array_keys($lastSiblingAtDepth) as $d) {
                if ($d > $depth) {
                    unset($lastSiblingAtDepth[$d]);
                }
            }
        }

        $dataHandler = $this->process($data, []);

        $uids = [];
        foreach ($newIds as $newId) {
            $uid = (int)($dataHandler->substNEWwithIDs[$newId] ?? 0);
            if ($uid === 0) {
                throw new CategoryWriteException('Category could not be created', $this->errorLog($dataHandler));
            }
            $uids[] = $uid;
        }
        return $uids;
    }

    /**
     * @param array{title?: string, hidden?: bool} $fields
     */
    public function update(int $uid, array $fields): void
    {
        $values = [];
        if (array_key_exists('title', $fields)) {
            $values['title'] = $fields['title'];
        }
        if (array_key_exists('hidden', $fields)) {
            $values['hidden'] = $fields['hidden'] ? 1 : 0;
        }
        if ($values === []) {
            return;
        }
        $this->process([self::TABLE => [$uid => $values]], []);
    }

    /**
     * Moves $uid under $parentUid (0 = top level), right after $afterUid or first when null.
     */
    public function move(int $uid, int $parentUid, ?int $afterUid = null): void
    {
        if ($uid === $parentUid || in_array($parentUid, $this->reader->getDescendantUids($uid), true)) {
            throw new CategoryWriteException('A category cannot be moved into itself or one of its descendants');
        }
        if ($afterUid === $uid) {
            return;
        }
        $row = $this->reader->findRow($uid) ?? throw new CategoryWriteException('Category not found');
        $this->normalizeSorting($parentUid, $parentUid === 0 ? (int)$row['pid'] : null);

        if ($afterUid !== null) {
            $target = -$afterUid;
        } else {
            // first position: top of the folder of the new siblings (or the parent's folder)
            $siblings = array_values(array_filter(
                $this->reader->getChildren($parentUid),
                static fn(array $child): bool => (int)$child['uid'] !== $uid
            ));
            $target = $siblings !== [] ? (int)$siblings[0]['pid'] : $this->resolveFolderPid($parentUid, (int)$row['pid']);
        }

        $data = (int)$row['parent'] !== $parentUid ? [self::TABLE => [$uid => ['parent' => $parentUid]]] : [];
        $this->process($data, [self::TABLE => [$uid => ['move' => $target]]]);
    }

    /**
     * Deletes $uid and its whole subtree (otherwise children would become orphans).
     *
     * @return list<int> deleted uids (to offer an undo)
     */
    public function deleteWithDescendants(int $uid): array
    {
        $uids = [...$this->reader->getDescendantUids($uid), $uid];
        $this->delete($uids);
        return $uids;
    }

    /**
     * @param list<int> $uids
     */
    public function delete(array $uids): void
    {
        $cmd = [];
        foreach ($uids as $uid) {
            $cmd[self::TABLE][$uid]['delete'] = 1;
        }
        if ($cmd !== []) {
            $this->process([], $cmd);
        }
    }

    /**
     * @param list<int> $uids
     */
    public function undelete(array $uids): void
    {
        $cmd = [];
        foreach ($uids as $uid) {
            $cmd[self::TABLE][$uid]['undelete'] = 1;
        }
        if ($cmd !== []) {
            $this->process([], $cmd);
        }
    }

    /**
     * Siblings sharing the same sorting value (typically all 0, records created by v3 via Extbase)
     * cannot be positioned relative to each other. Re-sequence them in their displayed order
     * (sorting, then title) with DataHandler move commands, so history and workspaces stay correct.
     */
    private function normalizeSorting(int $parentUid, ?int $storagePid): void
    {
        $siblings = $this->reader->getChildren($parentUid, $storagePid);
        $sortings = array_map(static fn(array $row): int => (int)$row['sorting'], $siblings);
        if (count($siblings) < 2 || count(array_unique($sortings)) === count($sortings)) {
            return;
        }
        // per folder: "move after X" would otherwise move a record into X's folder
        $cmd = [];
        $previousInFolder = [];
        foreach ($siblings as $sibling) {
            $uid = (int)$sibling['uid'];
            $pid = (int)$sibling['pid'];
            $cmd[self::TABLE][$uid]['move'] = isset($previousInFolder[$pid]) ? -$previousInFolder[$pid] : $pid;
            $previousInFolder[$pid] = $uid;
        }
        $this->process([], $cmd);
    }

    private function resolveFolderPid(int $parentUid, ?int $storagePid): int
    {
        if ($parentUid > 0) {
            $parent = $this->reader->findRow($parentUid) ?? throw new CategoryWriteException('Parent category not found');
            return (int)$parent['pid'];
        }
        return $storagePid ?? $this->settings->getDefaultStoragePid();
    }

    /**
     * @return int DataHandler pid value for the first top-level record
     */
    private function resolveInsertPosition(int $parentUid, ?int $afterUid, int $folderPid): int
    {
        if ($afterUid !== null) {
            $after = $this->reader->findRow($afterUid) ?? throw new CategoryWriteException('Sibling category not found');
            if ((int)$after['parent'] !== $parentUid) {
                throw new CategoryWriteException('The "after" category is not a child of the given parent');
            }
            return -$afterUid;
        }
        // append: right after the current last child, if any
        $children = $parentUid === 0 ? $this->reader->getChildren(0, $folderPid) : $this->reader->getChildren($parentUid);
        if ($children !== []) {
            return -(int)$children[array_key_last($children)]['uid'];
        }
        return $folderPid;
    }

    /**
     * @param array<string, mixed> $data
     * @param array<string, mixed> $cmd
     */
    private function process(array $data, array $cmd): DataHandler
    {
        $dataHandler = GeneralUtility::makeInstance(DataHandler::class);
        $dataHandler->start($data, $cmd);
        if ($data !== []) {
            $dataHandler->process_datamap();
        }
        if ($cmd !== []) {
            $dataHandler->process_cmdmap();
        }
        $this->reader->reset();

        $errors = $this->errorLog($dataHandler);
        if ($errors !== []) {
            throw new CategoryWriteException(implode("\n", $errors), $errors);
        }
        return $dataHandler;
    }

    /**
     * @return list<string>
     */
    private function errorLog(DataHandler $dataHandler): array
    {
        return $dataHandler->errorLog;
    }
}
