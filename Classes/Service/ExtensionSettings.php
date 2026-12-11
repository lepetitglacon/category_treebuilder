<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Service;

use TYPO3\CMS\Core\Configuration\ExtensionConfiguration;

/**
 * Typed access to the extension configuration (ext_conf_template.txt).
 */
final readonly class ExtensionSettings
{
    public function __construct(private ExtensionConfiguration $extensionConfiguration) {}

    public function getDefaultStoragePid(): int
    {
        return max(0, (int)($this->get()['defaultStoragePid'] ?? 0));
    }

    public function getImportIndentSpaces(): int
    {
        $spaces = (int)($this->get()['importIndentSpaces'] ?? 4);
        return $spaces > 0 ? $spaces : 4;
    }

    /**
     * @return array<string, mixed>
     */
    private function get(): array
    {
        try {
            $configuration = $this->extensionConfiguration->get('category_treebuilder');
        } catch (\Throwable) {
            return [];
        }
        return is_array($configuration) ? $configuration : [];
    }
}
