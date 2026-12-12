import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The PDF.js viewer reads the global set by the core module during initialization
await import('pdfjs-dist');

const { default: LinkService } = await import('./LinkService.js');

function clearHash() {
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

describe('LinkService', () => {
  describe('setPageHash', () => {
    beforeEach(clearHash);
    afterEach(clearHash);

    it('writes the page label of the given page to the URL hash', () => {
      const linkService = new LinkService();
      linkService.setSyncHashEnabled(true);
      linkService.setPageLabels(['i', 'ii', '1', '2']);

      linkService.setPageHash(2);

      expect(window.location.hash).toBe('#page=ii');
    });

    it('writes the page number when the page has no label', () => {
      const linkService = new LinkService();
      linkService.setSyncHashEnabled(true);
      linkService.setPageLabels(null);

      linkService.setPageHash(3);

      expect(window.location.hash).toBe('#page=3');
    });

    it('encodes labels that are not URL-safe', () => {
      const linkService = new LinkService();
      linkService.setSyncHashEnabled(true);
      linkService.setPageLabels(['A 1']);

      linkService.setPageHash(1);

      expect(window.location.hash).toBe('#page=A%201');
    });

    it('does not touch the URL hash when hash sync is disabled', () => {
      const linkService = new LinkService();
      linkService.setPageLabels(['i', 'ii']);

      linkService.setPageHash(2);

      expect(window.location.hash).toBe('');
    });
  });
});
