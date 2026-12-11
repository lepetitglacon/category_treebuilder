<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Service;

final class CategoryWriteException extends \RuntimeException
{
    /**
     * @param list<string> $errors DataHandler error log
     */
    public function __construct(string $message, private readonly array $errors = [], int $code = 0)
    {
        parent::__construct($message, $code);
    }

    /**
     * @return list<string>
     */
    public function getErrors(): array
    {
        return $this->errors;
    }
}
