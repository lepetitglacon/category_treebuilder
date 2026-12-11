<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Service;

/**
 * Plain-text tree format, one category per line, indentation = depth:
 *
 *     Products
 *         Furniture
 *             Chairs
 *     News
 *
 * A tab or $indentSpaces spaces count as one level. Pure functions, no TYPO3 dependency.
 * The same rules are implemented client-side (Resources/Private/TypeScript/text-tree.ts) for the live preview.
 */
final class TextTreeParser
{
    public const MAX_TITLE_LENGTH = 255;

    /**
     * @return array{items: list<array{title: string, depth: int, line: int}>, errors: list<array{line: int, message: string}>}
     */
    public function parse(string $text, int $indentSpaces = 4): array
    {
        $items = [];
        $errors = [];
        $previousDepth = -1;
        $lines = preg_split('/\R/u', $text) ?: [];

        foreach ($lines as $index => $line) {
            $lineNumber = $index + 1;
            if (trim($line) === '') {
                continue;
            }
            preg_match('/^[\t ]*/', $line, $match);
            $indent = $match[0];
            $depth = substr_count($indent, "\t") + intdiv(substr_count($indent, ' '), max(1, $indentSpaces));
            $title = trim($line);

            if ($depth > $previousDepth + 1) {
                $errors[] = [
                    'line' => $lineNumber,
                    'message' => sprintf('Indentation skips a level (expected at most %d, got %d)', $previousDepth + 1, $depth),
                ];
                $depth = $previousDepth + 1;
            }
            if (mb_strlen($title) > self::MAX_TITLE_LENGTH) {
                $errors[] = [
                    'line' => $lineNumber,
                    'message' => sprintf('Title is longer than %d characters', self::MAX_TITLE_LENGTH),
                ];
            }

            $items[] = ['title' => $title, 'depth' => $depth, 'line' => $lineNumber];
            $previousDepth = $depth;
        }

        return ['items' => $items, 'errors' => $errors];
    }

    /**
     * Inverse of parse(): tab-indented text of the given nodes and their children.
     *
     * @param list<array{title: string, children?: list<array<string, mixed>>}> $nodes
     */
    public function format(array $nodes, int $depth = 0): string
    {
        $text = '';
        foreach ($nodes as $node) {
            $text .= str_repeat("\t", $depth) . $node['title'] . "\n";
            $text .= $this->format($node['children'] ?? [], $depth + 1);
        }
        return $text;
    }
}
