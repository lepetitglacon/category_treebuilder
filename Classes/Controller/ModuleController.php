<?php

declare(strict_types=1);

namespace Petitglacon\CategoryTreebuilder\Controller;

use Petitglacon\CategoryTreebuilder\Service\CategoryTreeReader;
use Petitglacon\CategoryTreebuilder\Service\ExtensionSettings;
use Petitglacon\CategoryTreebuilder\Service\FakeCategoryGenerator;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use TYPO3\CMS\Backend\Attribute\AsController;
use TYPO3\CMS\Backend\Routing\UriBuilder;
use TYPO3\CMS\Backend\Template\Components\ButtonBar;
use TYPO3\CMS\Backend\Template\Components\ComponentFactory;
use TYPO3\CMS\Backend\Template\ModuleTemplate;
use TYPO3\CMS\Backend\Template\ModuleTemplateFactory;
use TYPO3\CMS\Core\Authentication\BackendUserAuthentication;
use TYPO3\CMS\Core\Core\Environment;
use TYPO3\CMS\Core\Imaging\IconFactory;
use TYPO3\CMS\Core\Imaging\IconSize;
use TYPO3\CMS\Core\Localization\LanguageService;
use TYPO3\CMS\Core\Page\PageRenderer;

#[AsController]
final readonly class ModuleController
{
    private const LLL = 'LLL:EXT:category_treebuilder/Resources/Private/Language/locallang_module.xlf:';

    public function __construct(
        private ModuleTemplateFactory $moduleTemplateFactory,
        private PageRenderer $pageRenderer,
        private ComponentFactory $componentFactory,
        private IconFactory $iconFactory,
        private UriBuilder $uriBuilder,
        private CategoryTreeReader $reader,
        private ExtensionSettings $settings,
        private FakeCategoryGenerator $fakeCategoryGenerator,
    ) {}

    public function index(ServerRequestInterface $request): ResponseInterface
    {
        $view = $this->moduleTemplateFactory->create($request);
        $view->setTitle($this->translate('module.title'));
        $this->addDocHeaderButtons($view);

        $this->pageRenderer->addInlineLanguageLabelFile('EXT:category_treebuilder/Resources/Private/Language/locallang_module.xlf');
        $this->pageRenderer->addCssFile('EXT:category_treebuilder/Resources/Public/Css/module.css');
        $this->pageRenderer->loadJavaScriptModule('@petitglacon/category-treebuilder/category-tree-app.js');

        $view->assign('config', json_encode($this->buildClientConfig($request), JSON_THROW_ON_ERROR | JSON_HEX_TAG | JSON_HEX_AMP));
        return $view->renderResponse('Module/Index');
    }

    /**
     * @return array<string, mixed>
     */
    private function buildClientConfig(ServerRequestInterface $request): array
    {
        $backendUser = $this->getBackendUser();
        $defaultStoragePid = $this->settings->getDefaultStoragePid();
        $moduleUrl = (string)$this->uriBuilder->buildUriFromRoute('category_treebuilder');

        return [
            'defaultStoragePid' => $defaultStoragePid,
            'storageFolders' => $this->reader->getStorageFolders($defaultStoragePid),
            'indentSpaces' => $this->settings->getImportIndentSpaces(),
            'canEdit' => $backendUser->check('tables_modify', CategoryTreeReader::TABLE),
            'isAdmin' => $backendUser->isAdmin(),
            'devTools' => Environment::getContext()->isDevelopment(),
            'fakerAvailable' => $this->fakeCategoryGenerator->isAvailable(),
            // FormEngine link, __UID__ is replaced client-side
            'editUrl' => (string)$this->uriBuilder->buildUriFromRoute('record_edit', [
                'edit' => [CategoryTreeReader::TABLE => ['__UID__' => 'edit']],
                'returnUrl' => $moduleUrl,
            ]),
        ];
    }

    /**
     * The core already adds a "Reload" button on the right.
     */
    private function addDocHeaderButtons(ModuleTemplate $view): void
    {
        $buttonBar = $view->getDocHeaderComponent()->getButtonBar();
        $buttons = [
            ['action' => 'create', 'label' => 'action.newCategory', 'icon' => 'actions-plus', 'group' => 1],
            ['action' => 'import', 'label' => 'action.importText', 'icon' => 'actions-database-import', 'group' => 2],
            ['action' => 'export', 'label' => 'action.exportText', 'icon' => 'actions-database-export', 'group' => 2],
        ];
        foreach ($buttons as $definition) {
            $button = $this->componentFactory->createGenericButton()
                ->setTag('button')
                ->setLabel($this->translate($definition['label']))
                ->setTitle($this->translate($definition['label']))
                ->setShowLabelText(true)
                ->setIcon($this->iconFactory->getIcon($definition['icon'], IconSize::SMALL))
                ->setAttributes(['type' => 'button', 'data-ctb-action' => $definition['action']]);
            $buttonBar->addButton($button, ButtonBar::BUTTON_POSITION_LEFT, $definition['group']);
        }

    }

    private function translate(string $key): string
    {
        return $this->getLanguageService()->sL(self::LLL . $key);
    }

    private function getBackendUser(): BackendUserAuthentication
    {
        return $GLOBALS['BE_USER'];
    }

    private function getLanguageService(): LanguageService
    {
        return $GLOBALS['LANG'];
    }
}
