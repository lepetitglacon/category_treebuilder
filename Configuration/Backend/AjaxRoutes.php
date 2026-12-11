<?php

use Petitglacon\CategoryTreebuilder\Controller\TreeApiController;

$routes = [
    'tree' => ['GET', 'tree'],
    'export' => ['GET', 'export'],
    'create' => ['POST', 'create'],
    'update' => ['POST', 'update'],
    'move' => ['POST', 'move'],
    'delete' => ['POST', 'delete'],
    'undelete' => ['POST', 'undelete'],
    'delete_all' => ['POST', 'deleteAll'],
    'import' => ['POST', 'import'],
    'generate' => ['POST', 'generate'],
];

$definitions = [];
foreach ($routes as $name => [$method, $action]) {
    $definitions['ctb_' . $name] = [
        'path' => '/category-treebuilder/' . str_replace('_', '-', $name),
        'methods' => [$method],
        'target' => TreeApiController::class . '::' . $action,
    ];
}
return $definitions;
