export const MAX_TITLE_LENGTH = 255;
export function parseTextTree(text, indentSpaces = 4) {
    const items = [];
    const errors = [];
    let previousDepth = -1;
    text.split(/\r\n|\r|\n/).forEach((line, index) => {
        const lineNumber = index + 1;
        if (line.trim() === '') {
            return;
        }
        const indent = /^[\t ]*/.exec(line)?.[0] ?? '';
        const tabs = (indent.match(/\t/g) ?? []).length;
        const spaces = (indent.match(/ /g) ?? []).length;
        let depth = tabs + Math.floor(spaces / Math.max(1, indentSpaces));
        const title = line.trim();
        if (depth > previousDepth + 1) {
            errors.push({ line: lineNumber, key: 'import.error.skip', args: [lineNumber, previousDepth + 1, depth] });
            depth = previousDepth + 1;
        }
        if ([...title].length > MAX_TITLE_LENGTH) {
            errors.push({ line: lineNumber, key: 'import.error.tooLong', args: [lineNumber] });
        }
        items.push({ title, depth, line: lineNumber });
        previousDepth = depth;
    });
    return { items, errors };
}
