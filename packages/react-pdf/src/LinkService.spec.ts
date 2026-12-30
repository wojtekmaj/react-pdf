import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The PDF.js viewer reads the global set by the core module during initialization
await import('pdfjs-dist');

const { default: LinkService } = await import('./LinkService.js');

function clearHash() {
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

describe('LinkService', () => {
  describe('getPageNumberFromHash', () => {
    function makeLinkService(labels: (string | null)[] | null, numPages = 4) {
      const linkService = new LinkService();
      linkService.setDocument({ numPages } as Parameters<typeof linkService.setDocument>[0]);
      linkService.setPageLabels(labels);
      return linkService;
    }

    it('resolves a page label to its page number', () => {
      const linkService = makeLinkService(['i', 'ii', '1', '2']);

      expect(linkService.getPageNumberFromHash('#page=ii')).toBe(2);
    });

    it('prefers a matching label over the same text as a page number', () => {
      const linkService = makeLinkService(['i', 'ii', '1', '2']);

      expect(linkService.getPageNumberFromHash('#page=1')).toBe(3);
    });

    it('falls back to a page number when the PDF has no labels', () => {
      const linkService = makeLinkService(null);

      expect(linkService.getPageNumberFromHash('#page=3')).toBe(3);
    });

    it('decodes an encoded label', () => {
      const linkService = makeLinkService(['A 1', 'A 2']);

      expect(linkService.getPageNumberFromHash('#page=A%202')).toBe(2);
    });

    it.each`
      hash
      ${''}
      ${'#'}
      ${'#page='}
      ${'#zoom=200'}
      ${'#page=99'}
      ${'#page=2a'}
      ${'#page=xiv'}
      ${'#page=%E0'}
    `('returns null for hash "$hash"', ({ hash }) => {
      const linkService = makeLinkService(['i', 'ii', '1', '2']);

      expect(linkService.getPageNumberFromHash(hash)).toBeNull();
    });
  });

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

    it('preserves the current history state when updating the URL hash', () => {
      const linkService = new LinkService();
      linkService.setSyncHashEnabled(true);

      const state = { key: 'document' };
      window.history.replaceState(state, '');

      linkService.setPageHash(2);

      expect(window.history.state).toEqual(state);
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
