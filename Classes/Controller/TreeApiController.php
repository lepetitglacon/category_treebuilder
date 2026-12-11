<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Controller;

use Petitglacon\CategoryTreebuilder\Http\JsonResult;
use Petitglacon\CategoryTreebuilder\Service\CategoryTreeReader;
use Petitglacon\CategoryTreebuilder\Service\CategoryWriteException;
use Petitglacon\CategoryTreebuilder\Service\CategoryWriter;
use Petitglacon\CategoryTreebuilder\Service\ExtensionSettings;
use Petitglacon\CategoryTreebuilder\Service\FakeCategoryGenerator;
use Petitglacon\CategoryTreebuilder\Service\TextTreeParser;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use TYPO3\CMS\Backend\Attribute\AsController;
use TYPO3\CMS\Core\Authentication\BackendUserAuthentication;
use TYPO3\CMS\Core\Core\Environment;

/**
 * JSON API of the module. Every write goes through CategoryWriter (DataHandler).
 * Request bodies are JSON; responses are {ok, message, data}, see JsonResult.
 */
#[AsController]
final readonly class TreeApiController
{
    public function __construct(
        private CategoryTreeReader $reader,
        private CategoryWriter $writer,
        private TextTreeParser $parser,
        private FakeCategoryGenerator $fakeCategoryGenerator,
        private ExtensionSettings $settings,
    ) {}

    public function tree(ServerRequestInterface $request): ResponseInterface
    {
        $storagePid = $this->optionalInt($request->getQueryParams()['storagePid'] ?? null);
        return JsonResult::ok([
            'tree' => $this->reader->getTree($storagePid),
            'storageFolders' => $this->reader->getStorageFolders($this->settings->getDefaultStoragePid()),
        ]);
    }

    public function create(ServerRequestInterface $request): ResponseInterface
    {
        return $this->write(function () use ($request): ResponseInterface {
            $body = $this->body($request);
            $title = $this->title($body['title'] ?? null);
            $uid = $this->writer->create(
                $title,
                (int)($body['parent'] ?? 0),
                $this->optionalInt($body['after'] ?? null),
                $this->optionalInt($body['storagePid'] ?? null),
            );
            return JsonResult::ok(['uid' => $uid]);
        });
    }

    public function update(ServerRequestInterface $request): ResponseInterface
    {
        return $this->write(function () use ($request): ResponseInterface {
            $body = $this->body($request);
            $uid = $this->requiredUid($body);
            $fields = [];
            if (array_key_exists('title', $body)) {
                $fields['title'] = $this->title($body['title']);
            }
            if (array_key_exists('hidden', $body)) {
                $fields['hidden'] = (bool)$body['hidden'];
            }
            $this->writer->update($uid, $fields);
            return JsonResult::ok(['uid' => $uid]);
        });
    }

    public function move(ServerRequestInterface $request): ResponseInterface
    {
        return $this->write(function () use ($request): ResponseInterface {
            $body = $this->body($request);
            $uid = $this->requiredUid($body);
            $this->writer->move($uid, (int)($body['parent'] ?? 0), $this->optionalInt($body['after'] ?? null));
            return JsonResult::ok(['uid' => $uid]);
        });
    }

    public function delete(ServerRequestInterface $request): ResponseInterface
    {
        return $this->write(function () use ($request): ResponseInterface {
            $uids = $this->writer->deleteWithDescendants($this->requiredUid($this->body($request)));
            return JsonResult::ok(['uids' => $uids]);
        });
    }

    public function undelete(ServerRequestInterface $request): ResponseInterface
    {
        return $this->write(function () use ($request): ResponseInterface {
            $uids = array_values(array_filter(array_map('intval', (array)($this->body($request)['uids'] ?? []))));
            $this->writer->undelete($uids);
            return JsonResult::ok(['uids' => $uids]);
        });
    }

    public function deleteAll(ServerRequestInterface $request): ResponseInterface
    {
        if (!$this->getBackendUser()->isAdmin()) {
            return JsonResult::error('Only administrators can delete all categories', 403);
        }
        return $this->write(function () use ($request): ResponseInterface {
            $storagePid = $this->optionalInt($this->body($request)['storagePid'] ?? null);
            $uids = $this->collectUids($this->reader->getTree($storagePid)['children']);
            $this->writer->delete($uids);
            return JsonResult::ok(['uids' => $uids]);
        });
    }

    public function import(ServerRequestInterface $request): ResponseInterface
    {
        return $this->write(function () use ($request): ResponseInterface {
            $body = $this->body($request);
            $parsed = $this->parser->parse((string)($body['text'] ?? ''), $this->settings->getImportIndentSpaces());
            if ($parsed['errors'] !== []) {
                return JsonResult::error('The text contains errors', 400, ['errors' => $parsed['errors']]);
            }
            if ($parsed['items'] === []) {
                return JsonResult::error('The text is empty');
            }
            $uids = $this->writer->createTree(
                $parsed['items'],
                (int)($body['parent'] ?? 0),
                $this->optionalInt($body['after'] ?? null),
                $this->optionalInt($body['storagePid'] ?? null),
            );
            return JsonResult::ok(['uids' => $uids]);
        });
    }

    public function export(ServerRequestInterface $request): ResponseInterface
    {
        $params = $request->getQueryParams();
        $tree = $this->reader->getTree($this->optionalInt($params['storagePid'] ?? null));
        $parent = (int)($params['parent'] ?? 0);
        $node = $parent === 0 ? $tree : $this->findNode($tree, $parent);
        if ($node === null) {
            return JsonResult::error('Category not found', 404);
        }
        // whole tree: top-level categories; a branch: the category itself and its descendants
        return JsonResult::ok(['text' => $this->parser->format($parent === 0 ? $node['children'] : [$node])]);
    }

    public function generate(ServerRequestInterface $request): ResponseInterface
    {
        if (!Environment::getContext()->isDevelopment()) {
            return JsonResult::error('Only available in Development context', 404);
        }
        if (!$this->fakeCategoryGenerator->isAvailable()) {
            return JsonResult::error('Install fakerphp/faker to generate categories', 501);
        }
        return $this->write(function () use ($request): ResponseInterface {
            $body = $this->body($request);
            $items = $this->fakeCategoryGenerator->generate((int)($body['count'] ?? 10));
            $uids = $this->writer->createTree(
                $items,
                (int)($body['parent'] ?? 0),
                null,
                $this->optionalInt($body['storagePid'] ?? null),
            );
            return JsonResult::ok(['uids' => $uids]);
        });
    }

    /**
     * @param callable(): ResponseInterface $action
     */
    private function write(callable $action): ResponseInterface
    {
        if (!$this->getBackendUser()->check('tables_modify', CategoryTreeReader::TABLE)) {
            return JsonResult::error('You are not allowed to modify categories', 403);
        }
        try {
            return $action();
        } catch (\InvalidArgumentException $e) {
            return JsonResult::error($e->getMessage(), 400);
        } catch (CategoryWriteException $e) {
            return JsonResult::error($e->getMessage(), 422, ['errors' => $e->getErrors()]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function body(ServerRequestInterface $request): array
    {
        $parsed = $request->getParsedBody();
        if (is_array($parsed) && $parsed !== []) {
            return $parsed;
        }
        $decoded = json_decode((string)$request->getBody(), true);
        return is_array($decoded) ? $decoded : [];
    }

    /**
     * @param array<string, mixed> $body
     */
    private function requiredUid(array $body): int
    {
        $uid = (int)($body['uid'] ?? 0);
        if ($uid <= 0) {
            throw new \InvalidArgumentException('Missing category uid');
        }
        return $uid;
    }

    private function title(mixed $value): string
    {
        $title = trim((string)$value);
        if ($title === '') {
            throw new \InvalidArgumentException('The title cannot be empty');
        }
        if (mb_strlen($title) > TextTreeParser::MAX_TITLE_LENGTH) {
            throw new \InvalidArgumentException('The title is too long');
        }
        return $title;
    }

    private function optionalInt(mixed $value): ?int
    {
        return $value === null || $value === '' || $value === 'all' ? null : (int)$value;
    }

    /**
     * @param list<array<string, mixed>> $nodes
     * @return list<int>
     */
    private function collectUids(array $nodes): array
    {
        $uids = [];
        foreach ($nodes as $node) {
            $uids[] = (int)$node['uid'];
            array_push($uids, ...$this->collectUids($node['children']));
        }
        return $uids;
    }

    /**
     * @param array<string, mixed> $node
     * @return array<string, mixed>|null
     */
    private function findNode(array $node, int $uid): ?array
    {
        foreach ($node['children'] as $child) {
            if ($child['uid'] === $uid) {
                return $child;
            }
            if (($found = $this->findNode($child, $uid)) !== null) {
                return $found;
            }
        }
        return null;
    }

    private function getBackendUser(): BackendUserAuthentication
    {
        return $GLOBALS['BE_USER'];
    }
}
