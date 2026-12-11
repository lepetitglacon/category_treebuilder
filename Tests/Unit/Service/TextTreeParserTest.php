<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Tests\Unit\Service;

use Petitglacon\CategoryTreebuilder\Service\TextTreeParser;
use PHPUnit\Framework\Attributes\Test;
use TYPO3\TestingFramework\Core\Unit\UnitTestCase;

final class TextTreeParserTest extends UnitTestCase
{
    private TextTreeParser $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->subject = new TextTreeParser();
    }

    #[Test]
    public function tabsDefineTheDepth(): void
    {
        $result = $this->subject->parse("Products\n\tFurniture\n\t\tChairs\n\tLighting\nNews");

        self::assertSame([], $result['errors']);
        self::assertSame(
            [['Products', 0], ['Furniture', 1], ['Chairs', 2], ['Lighting', 1], ['News', 0]],
            array_map(static fn(array $item): array => [$item['title'], $item['depth']], $result['items'])
        );
    }

    #[Test]
    public function spacesCountAsOneLevelPerConfiguredWidth(): void
    {
        $result = $this->subject->parse("A\n  B\n    C\n  D", 2);

        self::assertSame([0, 1, 2, 1], array_column($result['items'], 'depth'));
    }

    #[Test]
    public function emptyLinesAreIgnoredWithoutStoppingTheImport(): void
    {
        $result = $this->subject->parse("A\n\n   \n\tB\r\n\r\nC\n");

        self::assertSame(['A', 'B', 'C'], array_column($result['items'], 'title'));
        self::assertSame([1, 4, 6], array_column($result['items'], 'line'));
    }

    #[Test]
    public function skippingALevelIsReportedWithTheLineNumber(): void
    {
        $result = $this->subject->parse("A\n\t\t\tB\nC");

        self::assertCount(1, $result['errors']);
        self::assertSame(2, $result['errors'][0]['line']);
        // the item is clamped so the preview stays usable
        self::assertSame(1, $result['items'][1]['depth']);
    }

    #[Test]
    public function firstLineCannotBeIndented(): void
    {
        $result = $this->subject->parse("\tA");

        self::assertSame(1, $result['errors'][0]['line']);
    }

    #[Test]
    public function tooLongTitlesAreReported(): void
    {
        $result = $this->subject->parse(str_repeat('x', 256));

        self::assertSame(1, $result['errors'][0]['line']);
    }

    #[Test]
    public function titlesAreTrimmedAndKeepQuotesAndBackslashes(): void
    {
        $result = $this->subject->parse("  \"Quoted\" C:\\path  ");

        self::assertSame('"Quoted" C:\\path', $result['items'][0]['title']);
    }

    #[Test]
    public function formatIsTheInverseOfParse(): void
    {
        $text = "Products\n\tFurniture\n\t\tChairs\n\tLighting\nNews\n";
        $items = $this->subject->parse($text)['items'];

        // rebuild nested nodes from the flat list
        $root = ['children' => []];
        $stack = [&$root];
        foreach ($items as $item) {
            $node = ['title' => $item['title'], 'children' => []];
            $parent = &$stack[$item['depth']];
            $parent['children'][] = $node;
            $stack[$item['depth'] + 1] = &$parent['children'][array_key_last($parent['children'])];
            unset($parent);
        }

        self::assertSame($text, $this->subject->format($root['children']));
    }
}
