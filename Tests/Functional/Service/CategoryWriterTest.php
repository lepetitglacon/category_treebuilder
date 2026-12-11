<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Tests\Functional\Service;

use Petitglacon\CategoryTreebuilder\Service\CategoryTreeReader;
use Petitglacon\CategoryTreebuilder\Service\CategoryWriteException;
use Petitglacon\CategoryTreebuilder\Service\CategoryWriter;
use PHPUnit\Framework\Attributes\Test;
use TYPO3\CMS\Core\Database\ConnectionPool;
use TYPO3\CMS\Core\Localization\LanguageServiceFactory;
use TYPO3\TestingFramework\Core\Functional\FunctionalTestCase;

final class CategoryWriterTest extends FunctionalTestCase
{
    protected array $testExtensionsToLoad = ['petitglacon/category-treebuilder'];

    private CategoryWriter $subject;
    private CategoryTreeReader $reader;

    protected function setUp(): void
    {
        parent::setUp();
        $this->importCSVDataSet(__DIR__ . '/Fixtures/be_users.csv');
        $this->importCSVDataSet(__DIR__ . '/Fixtures/categories.csv');
        $backendUser = $this->setUpBackendUser(1);
        $GLOBALS['LANG'] = $this->get(LanguageServiceFactory::class)->createFromUserPreferences($backendUser);
        $this->subject = $this->get(CategoryWriter::class);
        $this->reader = $this->get(CategoryTreeReader::class);
    }

    #[Test]
    public function createAppendsAsLastChildInTheParentsFolder(): void
    {
        $uid = $this->subject->create('Decoration', 1);

        self::assertSame(['Furniture', 'Lighting', 'Decoration'], $this->childTitles(1));
        self::assertSame(10, $this->row($uid)['pid']);
    }

    #[Test]
    public function createAfterASiblingInsertsRightAfterIt(): void
    {
        $this->subject->create('Desks', 2, 3);

        self::assertSame(['Chairs', 'Desks', 'Tables'], $this->childTitles(2));
    }

    #[Test]
    public function createAtTopLevelUsesTheGivenStorageFolder(): void
    {
        $uid = $this->subject->create('Brand new', 0, null, 20);

        self::assertSame(20, $this->row($uid)['pid']);
        self::assertSame(['In other folder', 'Brand new'], $this->childTitles(0, 20));
    }

    #[Test]
    public function createTreeResolvesTemporaryIdsInOneOperation(): void
    {
        $uids = $this->subject->createTree([
            ['title' => 'Services', 'depth' => 0],
            ['title' => 'Delivery', 'depth' => 1],
            ['title' => 'Express', 'depth' => 2],
            ['title' => 'Standard', 'depth' => 2],
            ['title' => 'Assembly', 'depth' => 1],
            ['title' => 'Warranty', 'depth' => 0],
        ], 6);

        self::assertCount(6, $uids);
        self::assertSame(['Services', 'Warranty'], $this->childTitles(6));
        self::assertSame(['Delivery', 'Assembly'], $this->childTitles($uids[0]));
        self::assertSame(['Express', 'Standard'], $this->childTitles($uids[1]));
        self::assertSame(10, $this->row($uids[2])['pid']);
    }

    #[Test]
    public function writesAreRecordedInTheHistory(): void
    {
        $uid = $this->subject->create('Tracked', 0, null, 10);

        $count = $this->get(ConnectionPool::class)->getConnectionForTable('sys_history')
            ->count('*', 'sys_history', ['tablename' => 'sys_category', 'recuid' => $uid]);
        self::assertGreaterThan(0, $count);
    }

    #[Test]
    public function updateChangesTitleAndVisibility(): void
    {
        $this->subject->update(6, ['title' => 'Blog', 'hidden' => true]);

        $row = $this->row(6);
        self::assertSame('Blog', $row['title']);
        self::assertSame(1, $row['hidden']);
    }

    #[Test]
    public function moveChangesParentAndPutsTheCategoryFirstByDefault(): void
    {
        $this->subject->move(5, 2);

        self::assertSame(2, $this->row(5)['parent']);
        self::assertSame(['Lighting', 'Chairs', 'Tables'], $this->childTitles(2));
        self::assertSame(['Furniture'], $this->childTitles(1));
    }

    #[Test]
    public function moveAfterASiblingReordersWithinTheSameParent(): void
    {
        $this->subject->move(3, 2, 4);

        self::assertSame(['Tables', 'Chairs'], $this->childTitles(2));
    }

    #[Test]
    public function moveToTheTopLevel(): void
    {
        $this->subject->move(3, 0, 6);

        self::assertSame(0, $this->row(3)['parent']);
        self::assertSame(['Products', 'News', 'Chairs'], array_slice($this->childTitles(0, 10), 0, 3));
    }

    #[Test]
    public function moveIntoItsOwnSubtreeIsRejected(): void
    {
        $this->expectException(CategoryWriteException::class);
        $this->subject->move(1, 3);
    }

    /**
     * Records created by v3 (Extbase) all have sorting = 0: positions must still be honoured.
     */
    #[Test]
    public function createAfterASiblingWorksWhenSiblingsShareTheSameSorting(): void
    {
        $this->importCSVDataSet(__DIR__ . '/Fixtures/legacy_sorting.csv');

        $this->subject->create('Inserted', 6, 20);

        self::assertSame(['Alpha', 'Inserted', 'Beta', 'Gamma'], $this->childTitles(6));
    }

    #[Test]
    public function moveWorksWhenSiblingsShareTheSameSorting(): void
    {
        $this->importCSVDataSet(__DIR__ . '/Fixtures/legacy_sorting.csv');

        $this->subject->move(22, 6, 20);
        self::assertSame(['Alpha', 'Gamma', 'Beta'], $this->childTitles(6));

        $this->subject->move(21, 6);
        self::assertSame(['Beta', 'Alpha', 'Gamma'], $this->childTitles(6));
    }

    #[Test]
    public function deleteRemovesTheWholeSubtreeAndUndeleteRestoresIt(): void
    {
        $uids = $this->subject->deleteWithDescendants(2);
        sort($uids);

        self::assertSame([2, 3, 4], $uids);
        foreach ($uids as $uid) {
            self::assertSame(1, $this->row($uid)['deleted']);
        }
        self::assertSame(['Lighting'], $this->childTitles(1));

        $this->subject->undelete($uids);

        self::assertSame(['Furniture', 'Lighting'], $this->childTitles(1));
        self::assertSame(['Chairs', 'Tables'], $this->childTitles(2));
    }

    /**
     * @return list<string>
     */
    private function childTitles(int $parentUid, ?int $storagePid = null): array
    {
        $this->reader->reset();
        return array_map(static fn(array $row): string => (string)$row['title'], $this->reader->getChildren($parentUid, $storagePid));
    }

    /**
     * Raw record, including hidden and deleted ones.
     *
     * @return array<string, mixed>
     */
    private function row(int $uid): array
    {
        $queryBuilder = $this->get(ConnectionPool::class)->getQueryBuilderForTable('sys_category');
        $queryBuilder->getRestrictions()->removeAll();
        $row = $queryBuilder->select('*')->from('sys_category')
            ->where($queryBuilder->expr()->eq('uid', $uid))
            ->executeQuery()->fetchAssociative();
        self::assertIsArray($row);
        foreach (['uid', 'pid', 'parent', 'hidden', 'deleted', 'sorting'] as $field) {
            $row[$field] = (int)$row[$field];
        }
        return $row;
    }
}
