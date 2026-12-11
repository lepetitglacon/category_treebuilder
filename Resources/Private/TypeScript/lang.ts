/**
 * Labels come from locallang_module.xlf, injected by the module controller into TYPO3.lang.
 * Placeholders: %s and %d, replaced in order.
 */
export function t(key: string, ...args: Array<string | number>): string {
  const label = window.TYPO3?.lang?.[key] ?? key;
  let index = 0;
  return label.replace(/%[sd]/g, (match) => (index < args.length ? String(args[index++]) : match));
}
