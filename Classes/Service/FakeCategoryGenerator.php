<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Service;

/**
 * Dev tool: random nested categories, in the same flat format as TextTreeParser::parse().
 * Requires fakerphp/faker (suggested dependency).
 */
final class FakeCategoryGenerator
{
    public const MAX_COUNT = 500;
    private const MAX_DEPTH = 4;

    public function isAvailable(): bool
    {
        return class_exists(\Faker\Factory::class);
    }

    /**
     * @return list<array{title: string, depth: int}>
     */
    public function generate(int $count): array
    {
        if (!$this->isAvailable()) {
            throw new \LogicException('fakerphp/faker is not installed', 1733900001);
        }
        $count = max(1, min(self::MAX_COUNT, $count));
        $faker = \Faker\Factory::create();

        $items = [];
        $previousDepth = -1;
        for ($i = 0; $i < $count; $i++) {
            $maxDepth = min(self::MAX_DEPTH, $previousDepth + 1);
            // favour shallow trees: going deeper is less likely than staying or going up
            $depth = $maxDepth > 0 && $faker->boolean(35) ? $maxDepth : $faker->numberBetween(0, max(0, $maxDepth - 1));
            $items[] = ['title' => ucfirst($faker->words($faker->numberBetween(1, 3), true)), 'depth' => $depth];
            $previousDepth = $depth;
        }
        return $items;
    }
}
