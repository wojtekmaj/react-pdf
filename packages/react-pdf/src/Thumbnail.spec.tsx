import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { createRef, Suspense } from 'react';
import invariant from 'tiny-invariant';

import DocumentContext from './DocumentContext.js';
import { pdfjs } from './index.test.js';
import LinkService from './LinkService.js';
import Thumbnail from './Thumbnail.js';

import failingPdf from '../../../__mocks__/_failing_pdf.js';
import silentlyFailingPdf from '../../../__mocks__/_silently_failing_pdf.js';

import {
  createDeferred,
  loadPDF,
  makeAsyncCallback,
  muteConsole,
  restoreConsole,
} from '../../../test-utils.js';

import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { DocumentContextType, PageCallback } from './shared/types.js';

const pdfFile = await loadPDF('../../__mocks__/_pdf.pdf');
const pdfFile2 = await loadPDF('../../__mocks__/_pdf2.pdf');

function createPdfThatNeverLoads(): PDFDocumentProxy {
  return {
    getPage: () => new Promise(() => {}),
  } as unknown as PDFDocumentProxy;
}

async function renderWithContext(children: React.ReactNode, context: Partial<DocumentContextType>) {
  const { rerender, ...otherResult } = await render(
    <DocumentContext.Provider value={{ suspense: false, ...context } as DocumentContextType}>
      {children}
    </DocumentContext.Provider>,
  );

  return {
    ...otherResult,
    rerender: async (
      nextChildren: React.ReactNode,
      nextContext: Partial<DocumentContextType> = context,
    ) =>
      await rerender(
        <DocumentContext.Provider
          value={{ suspense: false, ...nextContext } as DocumentContextType}
        >
          {nextChildren}
        </DocumentContext.Provider>,
      ),
  };
}

describe('Thumbnail', () => {
  // Loaded PDF file
  let pdf: PDFDocumentProxy;
  let pdf2: PDFDocumentProxy;

  // Object with basic loaded page information that shall match after successful loading
  const desiredLoadedThumbnail: Partial<PDFPageProxy> = {};
  const desiredLoadedThumbnail2: Partial<PDFPageProxy> = {};
  const desiredLoadedThumbnail3: Partial<PDFPageProxy> = {};

  const linkService = new LinkService();

  beforeAll(async () => {
    pdf = await pdfjs.getDocument({ data: pdfFile.arrayBuffer }).promise;

    const page = await pdf.getPage(1);
    desiredLoadedThumbnail._pageIndex = page._pageIndex;
    desiredLoadedThumbnail._pageInfo = page._pageInfo;

    const page2 = await pdf.getPage(2);
    desiredLoadedThumbnail2._pageIndex = page2._pageIndex;
    desiredLoadedThumbnail2._pageInfo = page2._pageInfo;

    pdf2 = await pdfjs.getDocument({ data: pdfFile2.arrayBuffer }).promise;

    const page3 = await pdf2.getPage(1);
    desiredLoadedThumbnail3._pageIndex = page3._pageIndex;
    desiredLoadedThumbnail3._pageInfo = page3._pageInfo;
  });

  describe('loading', () => {
    it('loads a page and calls onLoadSuccess callback properly when placed inside Document', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} />, { pdf });

      expect.assertions(1);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedThumbnail]);
    });

    it('loads a page and calls onLoadSuccess callback properly when pdf prop is passed', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await render(<Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} pdf={pdf} />);

      expect.assertions(1);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedThumbnail]);
    });

    it('returns all desired parameters in onLoadSuccess callback', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
        makeAsyncCallback<[PageCallback]>();

      await renderWithContext(<Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} />, { pdf });

      expect.assertions(5);

      const [page] = await onLoadSuccessPromise;

      expect(page.width).toBeDefined();
      expect(page.height).toBeDefined();
      expect(page.originalWidth).toBeDefined();
      expect(page.originalHeight).toBeDefined();
      // Example of a method that got stripped away in the past
      expect(page.getTextContent).toBeInstanceOf(Function);
    });

    it('calls onLoadError when failed to load a page', async () => {
      const { func: onLoadError, promise: onLoadErrorPromise } = makeAsyncCallback();

      muteConsole();

      await renderWithContext(<Thumbnail onLoadError={onLoadError} pageIndex={0} />, {
        pdf: failingPdf,
      });

      expect.assertions(1);

      await expect(onLoadErrorPromise).resolves.toMatchObject([expect.any(Error)]);

      restoreConsole();
    });

    it('loads page when given pageIndex', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} />, { pdf });

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedThumbnail);
    });

    it('loads page when given pageNumber', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Thumbnail onLoadSuccess={onLoadSuccess} pageNumber={1} />, { pdf });

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedThumbnail);
    });

    it('loads page of a given number when given conflicting pageNumber and pageIndex', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(
        <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={1} pageNumber={1} />,
        {
          pdf,
        },
      );

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedThumbnail);
    });

    it('replaces a page properly when pdf is changed', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { rerender } = await renderWithContext(
        <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          pdf,
        },
      );

      expect.assertions(2);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedThumbnail]);

      const { func: onLoadSuccess2, promise: onLoadSuccessPromise2 } = makeAsyncCallback();

      await rerender(<Thumbnail onLoadSuccess={onLoadSuccess2} pageIndex={0} />, {
        pdf: pdf2,
      });

      await expect(onLoadSuccessPromise2).resolves.toMatchObject([desiredLoadedThumbnail3]);
    });

    it('replaces a page properly when pageNumber is changed', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { rerender } = await renderWithContext(
        <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          pdf,
        },
      );

      expect.assertions(2);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedThumbnail]);

      const { func: onLoadSuccess2, promise: onLoadSuccessPromise2 } = makeAsyncCallback();

      await rerender(<Thumbnail onLoadSuccess={onLoadSuccess2} pageIndex={1} />, {
        pdf,
      });

      await expect(onLoadSuccessPromise2).resolves.toMatchObject([desiredLoadedThumbnail2]);
    });

    it('throws an error when placed outside Document without pdf prop passed', async () => {
      muteConsole();

      await expect(render(<Thumbnail pageIndex={0} />)).rejects.toThrowError(
        'Invariant failed: Attempted to load a thumbnail, but no document was specified. Wrap <Thumbnail /> in a <Document /> or pass explicit `pdf` prop.',
      );

      restoreConsole();
    });
  });

  describe('rendering', () => {
    it('applies className to its wrapper when given a string', async () => {
      const className = 'testClassName';

      const { container } = await renderWithContext(
        <Thumbnail className={className} pageIndex={0} />,
        {
          pdf,
        },
      );

      const wrapper = container.querySelector('.react-pdf__Thumbnail');

      expect(wrapper).toHaveClass(className);
    });

    it('passes container element to inputRef properly', async () => {
      const inputRef = createRef<HTMLDivElement>();

      await renderWithContext(<Thumbnail inputRef={inputRef} pageIndex={1} />, {
        pdf: silentlyFailingPdf,
      });

      expect(inputRef.current).toBeInstanceOf(HTMLDivElement);
    });

    it('applies no-data class to its page wrapper when given neither pageIndex nor pageNumber', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Thumbnail />, { pdf });

      const wrapper = container.querySelector('.react-pdf__Thumbnail__page');

      expect(wrapper).toHaveClass('react-pdf__Thumbnail__page--no-data');

      restoreConsole();
    });

    it('applies loading class to its page wrapper when loading a page', async () => {
      const { container } = await renderWithContext(<Thumbnail pageIndex={0} />, {
        pdf: createPdfThatNeverLoads(),
      });

      const wrapper = container.querySelector('.react-pdf__Thumbnail__page');

      expect(wrapper).toHaveClass('react-pdf__Thumbnail__page--loading');
    });

    it('applies error class to its page wrapper when failed to load a page', async () => {
      const { func: onLoadError, promise: onLoadErrorPromise } = makeAsyncCallback();

      muteConsole();

      const { container } = await renderWithContext(
        <Thumbnail onLoadError={onLoadError} pageIndex={0} />,
        { pdf: failingPdf },
      );

      await onLoadErrorPromise;

      const wrapper = container.querySelector('.react-pdf__Thumbnail__page');

      expect(wrapper).toHaveClass('react-pdf__Thumbnail__page--error');

      restoreConsole();
    });

    it('passes canvas element to ThumbnailCanvas properly', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const canvasRef = createRef<HTMLCanvasElement>();

      const { container } = await renderWithContext(
        <Thumbnail canvasRef={canvasRef} onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        { pdf },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Thumbnail__page__canvas');

      expect(canvasRef.current).toBe(pageCanvas);
    });

    it('renders "No page specified." when given neither pageIndex nor pageNumber', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Thumbnail />, { pdf });

      const noData = container.querySelector('.react-pdf__message');

      expect(noData).toBeInTheDocument();
      expect(noData).toHaveTextContent('No page specified.');

      restoreConsole();
    });

    it('renders custom no data message when given nothing and noData is given', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Thumbnail noData="Nothing here" />, { pdf });

      const noData = container.querySelector('.react-pdf__message');

      expect(noData).toBeInTheDocument();
      expect(noData).toHaveTextContent('Nothing here');

      restoreConsole();
    });

    it('renders custom no data message when given nothing and noData is given as a function', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Thumbnail noData={() => 'Nothing here'} />, {
        pdf,
      });

      const noData = container.querySelector('.react-pdf__message');

      expect(noData).toBeInTheDocument();
      expect(noData).toHaveTextContent('Nothing here');

      restoreConsole();
    });

    it('renders "Loading page…" when loading a page', async () => {
      await renderWithContext(<Thumbnail pageIndex={0} />, {
        pdf: createPdfThatNeverLoads(),
      });

      const loading = page.getByText('Loading page…');

      expect(loading).toBeInTheDocument();
    });

    it('renders custom loading message when loading a page and loading prop is given', async () => {
      await renderWithContext(<Thumbnail loading="Loading" pageIndex={0} />, {
        pdf: createPdfThatNeverLoads(),
      });

      const loading = page.getByText('Loading', { exact: true });

      expect(loading).toBeInTheDocument();
    });

    it('renders custom loading message when loading a page and loading prop is given as a function', async () => {
      await renderWithContext(<Thumbnail loading={() => 'Loading'} pageIndex={0} />, {
        pdf: createPdfThatNeverLoads(),
      });

      const loading = page.getByText('Loading', { exact: true });

      expect(loading).toBeInTheDocument();
    });

    it('ignores pageIndex when given pageIndex and pageNumber', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(
        <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={1} pageNumber={1} />,
        {
          pdf,
        },
      );

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedThumbnail);
    });

    it('requests page to be rendered with default rotation when given nothing', async () => {
      const { func: onRenderSuccess, promise: onRenderSuccessPromise } =
        makeAsyncCallback<[PageCallback]>();

      const { container } = await renderWithContext(
        <Thumbnail onRenderSuccess={onRenderSuccess} pageIndex={0} />,
        { pdf },
      );

      const [page] = await onRenderSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Thumbnail__page__canvas');
      invariant(pageCanvas);

      const { width, height } = window.getComputedStyle(pageCanvas);

      const viewport = page.getViewport({ scale: pdfjs.PixelsPerInch.PDF_TO_CSS_UNITS });

      // Expect the canvas layer not to be rotated
      expect(Number.parseInt(width, 10)).toBe(Math.floor(viewport.width));
      expect(Number.parseInt(height, 10)).toBe(Math.floor(viewport.height));
    });

    it('requests page to be rendered with given rotation when given rotate prop', async () => {
      const { func: onRenderSuccess, promise: onRenderSuccessPromise } =
        makeAsyncCallback<[PageCallback]>();
      const rotate = 90;

      const { container } = await renderWithContext(
        <Thumbnail onRenderSuccess={onRenderSuccess} pageIndex={0} rotate={rotate} />,
        { pdf },
      );

      const [page] = await onRenderSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Thumbnail__page__canvas');
      invariant(pageCanvas);

      const { width, height } = window.getComputedStyle(pageCanvas);

      const viewport = page.getViewport({
        scale: pdfjs.PixelsPerInch.PDF_TO_CSS_UNITS,
        rotation: rotate,
      });

      // Expect the canvas layer to be rotated
      expect(Number.parseInt(width, 10)).toBe(Math.floor(viewport.width));
      expect(Number.parseInt(height, 10)).toBe(Math.floor(viewport.height));
    });

    it('requests page to be rendered in canvas mode by default', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        { pdf },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Thumbnail__page__canvas');

      expect(pageCanvas).toBeInTheDocument();
    });

    it('requests page not to be rendered when given renderMode = "none"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} renderMode="none" />,
        { pdf },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Thumbnail__page__canvas');

      expect(pageCanvas).not.toBeInTheDocument();
    });

    it('requests page to be rendered in canvas mode when given renderMode = "canvas"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} renderMode="canvas" />,
        { pdf },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Thumbnail__page__canvas');

      expect(pageCanvas).toBeInTheDocument();
    });

    it('requests page to be rendered in custom mode when given renderMode = "custom"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      function CustomRenderer() {
        return <div className="custom-renderer" />;
      }

      const { container } = await renderWithContext(
        <Thumbnail
          customRenderer={CustomRenderer}
          onLoadSuccess={onLoadSuccess}
          pageIndex={0}
          renderMode="custom"
        />,
        { pdf },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const customRenderer = container.querySelector('.custom-renderer');

      expect(customRenderer).toBeInTheDocument();
    });
  });

  it('requests page to be rendered at its size in CSS pixels by default', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();

    await renderWithContext(<Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} />, { pdf });

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toBeCloseTo(page.originalWidth * (96 / 72));
  });

  it('requests page to be rendered with a proper scale when given scale', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const scale = 1.5;

    await renderWithContext(
      <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} scale={scale} />,
      {
        pdf,
      },
    );

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toBeCloseTo(page.originalWidth * (96 / 72) * scale);
  });

  it('requests page to be rendered with a proper scale when given width', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const width = 600;

    await renderWithContext(
      <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} width={width} />,
      {
        pdf,
      },
    );

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toEqual(width);
  });

  it('requests page to be rendered with a proper scale when given width and scale (multiplies)', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const width = 600;
    const scale = 1.5;

    await renderWithContext(
      <Thumbnail onLoadSuccess={onLoadSuccess} pageIndex={0} scale={scale} width={width} />,
      {
        pdf,
      },
    );

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toBeCloseTo(width * scale);
  });

  it('requests page to be rendered with a proper scale when given height', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const height = 850;

    await renderWithContext(
      <Thumbnail height={height} onLoadSuccess={onLoadSuccess} pageIndex={0} />,
      {
        pdf,
      },
    );

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.height).toEqual(height);
  });

  it('requests page to be rendered with a proper scale when given height and scale (multiplies)', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const height = 850;
    const scale = 1.5;

    await renderWithContext(
      <Thumbnail height={height} onLoadSuccess={onLoadSuccess} pageIndex={0} scale={scale} />,
      {
        pdf,
      },
    );

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.height).toBeCloseTo(height * scale);
  });

  it('requests page to be rendered with a proper scale when given width and height (ignores height)', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const width = 600;
    const height = 100;

    await renderWithContext(
      <Thumbnail height={height} onLoadSuccess={onLoadSuccess} pageIndex={0} width={width} />,
      {
        pdf,
      },
    );

    expect.assertions(2);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toEqual(width);
    // Expect proportions to be correct even though invalid height was provided
    expect(page.height).toEqual(page.originalHeight * (page.width / page.originalWidth));
  });

  it('requests page to be rendered with a proper scale when given width, height and scale (ignores height, multiplies)', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const width = 600;
    const height = 100;
    const scale = 1.5;

    await renderWithContext(
      <Thumbnail
        height={height}
        onLoadSuccess={onLoadSuccess}
        pageIndex={0}
        scale={scale}
        width={width}
      />,
      { pdf },
    );

    expect.assertions(2);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toBeCloseTo(width * scale);
    // Expect proportions to be correct even though invalid height was provided
    expect(page.height).toEqual(page.originalHeight * (page.width / page.originalWidth));
  });

  it('calls onClick callback when clicked a page (sample of mouse events family)', async () => {
    const onClick = vi.fn();

    const { container } = await renderWithContext(<Thumbnail onClick={onClick} />, {
      linkService,
      pdf,
    });

    const page = container.querySelector('.react-pdf__Thumbnail__page');
    invariant(page);

    await userEvent.click(page);

    expect(onClick).toHaveBeenCalled();
  });

  function triggerTouchStart(element: HTMLElement) {
    element.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true }));
  }

  it('calls onTouchStart callback when touched a page (sample of touch events family)', async () => {
    const onTouchStart = vi.fn();

    const { container } = await renderWithContext(<Thumbnail onTouchStart={onTouchStart} />, {
      linkService,
      pdf,
    });

    const page = container.querySelector<HTMLDivElement>('.react-pdf__Thumbnail__page');
    invariant(page);

    triggerTouchStart(page);

    expect(onTouchStart).toHaveBeenCalled();
  });

  describe('Suspense', () => {
    const documents: PDFDocumentLoadingTask[] = [];

    async function loadDocument(data = pdfFile.arrayBuffer): Promise<PDFDocumentProxy> {
      const task = pdfjs.getDocument({ data });
      documents.push(task);

      return task.promise;
    }

    afterAll(async () => {
      await Promise.all(documents.map((task) => task.destroy()));
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    let loadedPage: PDFPageProxy;

    beforeAll(async () => {
      const pdf = await loadDocument();
      loadedPage = await pdf.getPage(1);
    });

    it('suspends thumbnails by default', async () => {
      const pdf = await loadDocument();
      const pending = createDeferred<PDFPageProxy>();
      vi.spyOn(pdf, 'getPage').mockReturnValue(pending.promise);

      await render(
        <Suspense fallback={<p>Thumbnail loader</p>}>
          <Thumbnail pageNumber={1} pdf={pdf} renderMode="none">
            <p>Thumbnail ready</p>
          </Thumbnail>
        </Suspense>,
      );

      await expect.element(page.getByText('Thumbnail loader')).toBeVisible();
      pending.resolve(loadedPage);
      await expect.element(page.getByText('Thumbnail ready')).toBeVisible();
    });
  });
});
