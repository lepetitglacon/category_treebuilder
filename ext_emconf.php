<?php

/**
 * Kept for TER / Tailor, which still read this file.
 * TYPO3 14.3 ignores it because composer.json declares "version" and "providesPackages"
 * (see Feature #108345): keep both versions in sync.
 */
$EM_CONF[$_EXTKEY] = [
    'title' => 'Category Tree Builder',
    'description' => 'Build and manage your category tree: drag & drop, inline editing, plain-text import/export.',
    'category' => 'module',
    'author' => 'petitglacon',
    'author_email' => 'estebangagneur03@gmail.com',
    'state' => 'beta',
    'version' => '4.0.0',
    'constraints' => [
        'depends' => [
            'typo3' => '14.3.0-14.99.99',
            'php' => '8.2.0-8.99.99',
        ],
        'conflicts' => [],
        'suggests' => [],
    ],
];
