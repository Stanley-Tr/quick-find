import { describe, expect, it } from 'vitest';
import {
  normalizeFilePath,
  normalizeTarget,
  normalizeUrl,
  QuickFindError,
} from '../src/index.js';

describe('normalizeFilePath (A3)', () => {
  it('normalizes slashes, casing, and trims whitespace while preserving original target', () => {
    const a = normalizeFilePath('  C:\\Docs\\A.pptx  ');
    const b = normalizeFilePath('c:/docs/a.pptx');

    expect(a.target).toBe('C:\\Docs\\A.pptx');
    expect(a.fileName).toBe('A.pptx');
    expect(a.normalizedTarget).toBe('c:\\docs\\a.pptx');

    expect(b.target).toBe('c:/docs/a.pptx');
    expect(b.fileName).toBe('a.pptx');
    expect(b.normalizedTarget).toBe(a.normalizedTarget);
  });

  it('collapses duplicate slashes and strips trailing slashes while keeping drive root', () => {
    expect(normalizeFilePath('D:\\\\Work///Sub\\Report.pdf').normalizedTarget).toBe(
      'd:\\work\\sub\\report.pdf',
    );
    expect(normalizeFilePath('C:\\Docs\\File.txt\\').normalizedTarget).toBe(
      'c:\\docs\\file.txt',
    );
    expect(normalizeFilePath('C:\\').normalizedTarget).toBe('c:\\');
  });

  it('preserves UNC prefix while collapsing inner duplicate slashes', () => {
    const unc = normalizeFilePath('\\\\NAS-Server\\Share\\\\Docs/Plan.docx');
    expect(unc.normalizedTarget).toBe('\\\\nas-server\\share\\docs\\plan.docx');
    expect(unc.fileName).toBe('Plan.docx');
  });

  it('rejects empty or whitespace-only paths', () => {
    expect(() => normalizeFilePath('   ')).toThrowError(QuickFindError);
    try {
      normalizeFilePath('');
    } catch (error) {
      expect((error as QuickFindError).code).toBe('INVALID_INPUT');
    }
  });
});

describe('normalizeUrl (A3 & Rule 4)', () => {
  it('lowercases protocol and host while strictly preserving pathname, query, and hash', () => {
    const upper = normalizeUrl('  HTTPS://Example.COM/Path/Page?Id=1&Sort=Asc#Top  ');
    const lower = normalizeUrl('https://example.com/Path/Page?Id=1&Sort=Asc#Top');

    expect(upper.target).toBe('HTTPS://Example.COM/Path/Page?Id=1&Sort=Asc#Top');
    expect(upper.fileName).toBe('');
    expect(upper.normalizedTarget).toBe('https://example.com/Path/Page?Id=1&Sort=Asc#Top');
    expect(upper.normalizedTarget).toBe(lower.normalizedTarget);
  });

  it('never collapses different paths or query parameters on the same domain', () => {
    const page1 = normalizeUrl('https://example.com/page?id=1');
    const page2 = normalizeUrl('https://example.com/page?id=2');
    const pathCase = normalizeUrl('https://example.com/Page?id=1');

    expect(page1.normalizedTarget).not.toBe(page2.normalizedTarget);
    expect(page1.normalizedTarget).not.toBe(pathCase.normalizedTarget);
  });

  it('rejects empty or malformed URLs', () => {
    expect(() => normalizeUrl('')).toThrowError(QuickFindError);
    expect(() => normalizeUrl('not-a-valid-url')).toThrowError(QuickFindError);
    expect(() => normalizeTarget('unknown' as 'file', 'abc')).toThrowError(QuickFindError);
  });
});
