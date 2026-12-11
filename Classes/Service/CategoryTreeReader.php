<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Service;

use TYPO3\CMS\Backend\Utility\BackendUtility;
use TYPO3\CMS\Core\Context\Context;
use TYPO3\CMS\Core\Database\Connection;
use TYPO3\CMS\Core\Database\ConnectionPool;
use TYPO3\CMS\Core\Database\Query\Restriction\DeletedRestriction;
use TYPO3\CMS\Core\Database\Query\Restriction\WorkspaceRestriction;

/**
 * Read side: loads sys_category records (default language, workspace aware) and builds the tree.
 *
 * A node is an array: {uid, pid, parent, title, hidden, sorting, orphan, children}.
 * The virtual root has uid 0 and contains every top-level category.
 */
final class CategoryTreeReader
{
    public const TABLE = 'sys_category';

    /** @var array<int, array<string, mixed>>|null */
    private ?array $allRows = null;

    public function __construct(
        private readonly ConnectionPool $connectionPool,
        private readonly Context $context,
    ) {}

    /**
     * @return array<string, mixed> the virtual root node
     */
    public function getTree(?int $storagePid = null): array
    {
        $rows = $this->fetchRows($storagePid);

        $childrenByParent = [];
        foreach ($rows as $row) {
            $parent = (int)$row['parent'];
            // parent missing (deleted, other storage folder, other language): attach to the root
            $orphan = $parent !== 0 && !isset($rows[$parent]);
            $childrenByParent[$orphan ? 0 : $parent][] = $this->toNode($row, $orphan);
        }

        $visited = [];
        $root = [
            'uid' => 0,
            'pid' => $storagePid ?? 0,
            'parent' => null,
            'title' => '',
            'hidden' => false,
            'sorting' => 0,
            'orphan' => false,
            'children' => $this->buildChildren($childrenByParent, 0, $visited),
        ];

        // records only reachable through a parent cycle (A -> B -> A) are never visited from the root:
        // show them at the top level so they stay editable
        foreach ($rows as $uid => $row) {
            if (!isset($visited[$uid])) {
                $visited[$uid] = true;
                $node = $this->toNode($row, true);
                $node['children'] = $this->buildChildren($childrenByParent, $uid, $visited);
                $root['children'][] = $node;
            }
        }

        return $root;
    }

    /**
     * Uids of every descendant of $uid (not including $uid), across all storage folders.
     *
     * @return list<int>
     */
    public function getDescendantUids(int $uid): array
    {
        $childrenByParent = [];
        foreach ($this->fetchRows(null) as $row) {
            $childrenByParent[(int)$row['parent']][] = (int)$row['uid'];
        }
        $result = [];
        $queue = $childrenByParent[$uid] ?? [];
        while ($queue !== []) {
            $current = array_shift($queue);
            if (isset($result[$current]) || $current === $uid) {
                continue;
            }
            $result[$current] = $current;
            array_push($queue, ...($childrenByParent[$current] ?? []));
        }
        return array_values($result);
    }

    /**
     * Direct children of $parentUid, ordered like the tree.
     *
     * @return list<array<string, mixed>>
     */
    public function getChildren(int $parentUid, ?int $storagePid = null): array
    {
        $children = array_filter(
            $this->fetchRows($storagePid),
            static fn(array $row): bool => (int)$row['parent'] === $parentUid
        );
        return array_values($children);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findRow(int $uid): ?array
    {
        return $this->fetchRows(null)[$uid] ?? null;
    }

    /**
     * Folders that contain categories, plus the configured default folder.
     *
     * @return list<array{pid: int, title: string, count: int}>
     */
    public function getStorageFolders(int $defaultStoragePid): array
    {
        $counts = [];
        foreach ($this->fetchRows(null) as $row) {
            $counts[(int)$row['pid']] = ($counts[(int)$row['pid']] ?? 0) + 1;
        }
        $counts[$defaultStoragePid] ??= 0;
        ksort($counts);

        $folders = [];
        foreach ($counts as $pid => $count) {
            $page = $pid > 0 ? BackendUtility::getRecord('pages', $pid, 'title') : null;
            $folders[] = [
                'pid' => $pid,
                'title' => $pid === 0 ? '' : (string)($page['title'] ?? ''),
                'count' => $count,
            ];
        }
        return $folders;
    }

    /**
     * Must be called after writes so the next read sees fresh data.
     */
    public function reset(): void
    {
        $this->allRows = null;
    }

    /**
     * @return array<int, array<string, mixed>> rows indexed by uid, ordered by sorting then title
     */
    private function fetchRows(?int $storagePid): array
    {
        if ($this->allRows === null) {
            $this->allRows = $this->loadAllRows();
        }
        if ($storagePid === null) {
            return $this->allRows;
        }
        return array_filter($this->allRows, static fn(array $row): bool => (int)$row['pid'] === $storagePid);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function loadAllRows(): array
    {
        $workspaceId = (int)$this->context->getPropertyFromAspect('workspace', 'id', 0);

        $queryBuilder = $this->connectionPool->getQueryBuilderForTable(self::TABLE);
        $queryBuilder->getRestrictions()
            ->removeAll()
            ->add(new DeletedRestriction())
            ->add(new WorkspaceRestriction($workspaceId));

        $result = $queryBuilder
            ->select('uid', 'pid', 'parent', 'title', 'hidden', 'sorting', 't3ver_oid', 't3ver_wsid', 't3ver_state')
            ->from(self::TABLE)
            ->where(
                $queryBuilder->expr()->in(
                    'sys_language_uid',
                    $queryBuilder->createNamedParameter([0, -1], Connection::PARAM_INT_ARRAY)
                )
            )
            ->orderBy('sorting')
            ->addOrderBy('title')
            ->executeQuery();

        $rows = [];
        while ($row = $result->fetchAssociative()) {
            if ($workspaceId > 0) {
                BackendUtility::workspaceOL(self::TABLE, $row, $workspaceId, true);
                if (!is_array($row)) {
                    continue; // deleted in this workspace
                }
            }
            $rows[(int)$row['uid']] = $row;
        }

        if ($workspaceId > 0) {
            // overlays may change sorting/parent: re-sort to keep the tree order right
            uasort($rows, static fn(array $a, array $b): int => [(int)$a['sorting'], (string)$a['title']] <=> [(int)$b['sorting'], (string)$b['title']]);
        }

        return $rows;
    }

    /**
     * @param array<int, list<array<string, mixed>>> $childrenByParent
     * @param array<int, true> $visited
     * @return list<array<string, mixed>>
     */
    private function buildChildren(array $childrenByParent, int $parentUid, array &$visited): array
    {
        $nodes = [];
        foreach ($childrenByParent[$parentUid] ?? [] as $node) {
            $uid = (int)$node['uid'];
            if (isset($visited[$uid])) {
                continue; // cycle
            }
            $visited[$uid] = true;
            $node['children'] = $this->buildChildren($childrenByParent, $uid, $visited);
            $nodes[] = $node;
        }
        return $nodes;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function toNode(array $row, bool $orphan): array
    {
        return [
            'uid' => (int)$row['uid'],
            'pid' => (int)$row['pid'],
            'parent' => (int)$row['parent'],
            'title' => (string)$row['title'],
            'hidden' => (bool)$row['hidden'],
            'sorting' => (int)$row['sorting'],
            'orphan' => $orphan,
            'children' => [],
        ];
    }
}
