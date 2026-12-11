<?php

use Petitglacon\CategoryTreebuilder\Controller\ModuleController;

return [
    'category_treebuilder' => [
        'parent' => 'admin',
        'position' => ['after' => 'system_log'],
        'access' => 'user',
        'workspaces' => '*',
        'path' => '/module/category-treebuilder',
        'aliases' => ['tools_CategoryTreebuilder'],
        'iconIdentifier' => 'category_treebuilder',
        'labels' => 'LLL:EXT:category_treebuilder/Resources/Private/Language/locallang_mod.xlf',
        'routes' => [
            '_default' => [
                'target' => ModuleController::class . '::index',
            ],
        ],
    ],
];
