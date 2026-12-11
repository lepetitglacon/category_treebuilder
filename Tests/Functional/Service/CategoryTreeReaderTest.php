<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Tests\Functional\Service;

use Petitglacon\CategoryTreebuilder\Service\CategoryTreeReader;
use PHPUnit\Framework\Attributes\Test;
use TYPO3\TestingFramework\Core\Functional\FunctionalTestCase;

final class CategoryTreeReaderTest extends FunctionalTestCase
{
    protected array $testExtensionsToLoad = ['petitglacon/category-treebuilder'];

    private CategoryTreeReader $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->importCSVDataSet(__DIR__ . '/Fixtures/categories.csv');
        $this->subject = $this->get(CategoryTreeReader::class);
    }

    #[Test]
    public function buildsTheNestedTreeOrderedBySortingThenTitle(): void
    {
        $tree = $this->subject->getTree();

        self::assertSame(0, $tree['uid']);
        self::assertSame(
            [
                'In other folder' => [],
                'Products' => ['Furniture' => ['Chairs' => [], 'Tables' => []], 'Lighting' => []],
                'News' => [],
                'Archive' => [],
                'Orphan' => [],
                'Cycle A' => ['Cycle B' => []],
            ],
            $this->titles($tree['children'])
        );
    }

    #[Test]
    public function hiddenCategoriesAreIncludedAndFlagged(): void
    {
        $archive = $this->findByTitle($this->subject->getTree()['children'], 'Archive');

        self::assertTrue($archive['hidden']);
    }

    #[Test]
    public function categoriesWithAMissingParentAreAttachedToTheRootAsOrphans(): void
    {
        $children = $this->subject->getTree()['children'];

        self::assertTrue($this->findByTitle($children, 'Orphan')['orphan']);
        self::assertFalse($this->findByTitle($children, 'Products')['orphan']);
    }

    #[Test]
    public function parentCyclesDoNotLoopAndStayReachable(): void
    {
        $cycleA = $this->findByTitle($this->subject->getTree()['children'], 'Cycle A');

        self::assertTrue($cycleA['orphan']);
        self::assertSame('Cycle B', $cycleA['children'][0]['title']);
        self::assertSame([], $cycleA['children'][0]['children']);
    }

    #[Test]
    public function translationsAndDeletedRecordsAreExcluded(): void
    {
        $titles = json_encode($this->titles($this->subject->getTree()['children']), JSON_THROW_ON_ERROR);

        self::assertStringNotContainsString('Produits', $titles);
        self::assertStringNotContainsString('Deleted child', $titles);
    }

    #[Test]
    public function storagePidRestrictsTheTreeToOneFolder(): void
    {
        self::assertSame(['In other folder' => []], $this->titles($this->subject->getTree(20)['children']));
        self::assertArrayNotHasKey('In other folder', $this->titles($this->subject->getTree(10)['children']));
    }

    #[Test]
    public function descendantUidsAreCollectedRecursively(): void
    {
        $descendants = $this->subject->getDescendantUids(1);
        sort($descendants);

        self::assertSame([2, 3, 4, 5], $descendants);
        self::assertSame([], $this->subject->getDescendantUids(3));
    }

    #[Test]
    public function storageFoldersListFoldersWithCategoriesAndTheDefaultOne(): void
    {
        $folders = $this->subject->getStorageFolders(0);

        self::assertSame(
            [['pid' => 0, 'title' => '', 'count' => 0], ['pid' => 10, 'title' => 'Categories', 'count' => 10], ['pid' => 20, 'title' => 'Other folder', 'count' => 1]],
            $folders
        );
    }

    /**
     * @param list<array<string, mixed>> $nodes
     * @return array<string, mixed>
     */
    private function titles(array $nodes): array
    {
        $result = [];
        foreach ($nodes as $node) {
            $result[$node['title']] = $this->titles($node['children']);
        }
        return $result;
    }

    /**
     * @param list<array<string, mixed>> $nodes
     * @return array<string, mixed>
     */
    private function findByTitle(array $nodes, string $title): array
    {
        foreach ($nodes as $node) {
            if ($node['title'] === $title) {
                return $node;
            }
        }
        self::fail('Node "' . $title . '" not found');
    }
}
