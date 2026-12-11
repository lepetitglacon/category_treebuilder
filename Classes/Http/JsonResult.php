<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Http;

use Psr\Http\Message\ResponseInterface;
use TYPO3\CMS\Core\Http\JsonResponse;

/**
 * Uniform API response: {ok, message, data} with a meaningful HTTP status.
 */
final class JsonResult
{
    public static function ok(mixed $data = null, string $message = ''): ResponseInterface
    {
        return new JsonResponse(['ok' => true, 'message' => $message, 'data' => $data]);
    }

    public static function error(string $message, int $status = 400, mixed $data = null): ResponseInterface
    {
        return new JsonResponse(['ok' => false, 'message' => $message, 'data' => $data], $status);
    }
}
