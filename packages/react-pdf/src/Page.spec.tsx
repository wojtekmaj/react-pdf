/// <reference types="vite/client" />

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { createRef, Suspense, startTransition, useEffect, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import invariant from 'tiny-invariant';

import Document from './Document.js';
import DocumentContext from './DocumentContext.js';
import { pdfjs } from './index.test.js';
import LinkService from './LinkService.js';
import Page from './Page.js';

import './Page/AnnotationLayer.css';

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
import type { FallbackProps } from 'react-error-boundary';
import type { DocumentContextType, PageCallback } from './shared/types.js';

const pdfFile = await loadPDF('../../__mocks__/_pdf.pdf');
const pdfFile2 = await loadPDF('../../__mocks__/_pdf2.pdf');
const pdfFile4 = await loadPDF('../../__mocks__/_pdf4.pdf');
const pdfFile5 = await loadPDF('../../__mocks__/_pdf5.pdf');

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

function renderError({ error }: FallbackProps): React.ReactNode {
  return <div role="alert">{error instanceof Error ? error.message : String(error)}</div>;
}

describe('Page', () => {
  const linkService = new LinkService();

  // Loaded PDF file
  let pdf: PDFDocumentProxy;
  let pdf2: PDFDocumentProxy;
  let pdf4: PDFDocumentProxy;
  let pdf5: PDFDocumentProxy;

  // Object with basic loaded page information that shall match after successful loading
  const desiredLoadedPage: Partial<PDFPageProxy> = {};
  const desiredLoadedPage2: Partial<PDFPageProxy> = {};
  const desiredLoadedPage3: Partial<PDFPageProxy> = {};

  // Callbacks used in registerPage and unregisterPage callbacks
  let registerPageArguments: [number, HTMLDivElement];
  let unregisterPageArguments: [number];

  beforeAll(async () => {
    pdf = await pdfjs.getDocument({ data: pdfFile.arrayBuffer }).promise;

    const page = await pdf.getPage(1);
    desiredLoadedPage._pageIndex = page._pageIndex;
    desiredLoadedPage._pageInfo = page._pageInfo;

    const page2 = await pdf.getPage(2);
    desiredLoadedPage2._pageIndex = page2._pageIndex;
    desiredLoadedPage2._pageInfo = page2._pageInfo;

    pdf2 = await pdfjs.getDocument({ data: pdfFile2.arrayBuffer }).promise;

    const page3 = await pdf2.getPage(1);
    desiredLoadedPage3._pageIndex = page3._pageIndex;
    desiredLoadedPage3._pageInfo = page3._pageInfo;

    registerPageArguments = [page._pageIndex, expect.any(HTMLDivElement)];
    unregisterPageArguments = [page._pageIndex];

    pdf4 = await pdfjs.getDocument({ data: pdfFile4.arrayBuffer }).promise;

    pdf5 = await pdfjs.getDocument({ data: pdfFile5.arrayBuffer }).promise;
  });

  describe('loading', () => {
    it('loads a page and calls onLoadSuccess callback properly when placed inside Document', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={0} />, {
        linkService,
        pdf,
      });

      expect.assertions(1);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedPage]);
    });

    it('loads a page and calls onLoadSuccess callback properly when pdf prop is passed', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await render(
        <Page
          onLoadSuccess={onLoadSuccess}
          pageIndex={0}
          pdf={pdf}
          renderAnnotationLayer={false}
        />,
      );

      expect.assertions(1);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedPage]);
    });

    it('returns all desired parameters in onLoadSuccess callback', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
        makeAsyncCallback<[PageCallback]>();

      await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={0} />, {
        linkService,
        pdf,
      });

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

      await renderWithContext(<Page onLoadError={onLoadError} pageIndex={0} />, {
        linkService,
        pdf: failingPdf,
      });

      expect.assertions(1);

      await expect(onLoadErrorPromise).resolves.toMatchObject([expect.any(Error)]);

      restoreConsole();
    });

    it('loads page when given pageIndex', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={0} />, {
        linkService,
        pdf,
      });

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedPage);
    });

    it('loads page when given pageNumber', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageNumber={1} />, {
        linkService,
        pdf,
      });

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedPage);
    });

    it('loads page of a given number when given conflicting pageNumber and pageIndex', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={1} pageNumber={1} />, {
        linkService,
        pdf,
      });

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedPage);
    });

    it('calls registerPage when loaded a page', async () => {
      const { func: registerPage, promise: registerPagePromise } = makeAsyncCallback();

      await renderWithContext(<Page pageIndex={0} />, {
        linkService,
        pdf,
        registerPage,
      });

      expect.assertions(1);

      await expect(registerPagePromise).resolves.toMatchObject(registerPageArguments);
    });

    it('calls unregisterPage on unmount', async () => {
      const { func: unregisterPage, promise: nuregisterPagePromise } = makeAsyncCallback();

      const { unmount } = await renderWithContext(<Page pageIndex={0} />, {
        linkService,
        pdf,
        unregisterPage,
      });

      await unmount();

      expect.assertions(1);

      await expect(nuregisterPagePromise).resolves.toMatchObject(unregisterPageArguments);
    });

    it('replaces a page properly when pdf is changed', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { rerender } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(2);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedPage]);

      const { func: onLoadSuccess2, promise: onLoadSuccessPromise2 } = makeAsyncCallback();

      await rerender(<Page onLoadSuccess={onLoadSuccess2} pageIndex={0} />, {
        linkService,
        pdf: pdf2,
      });

      await expect(onLoadSuccessPromise2).resolves.toMatchObject([desiredLoadedPage3]);
    });

    it('replaces a page properly when pageNumber is changed', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { rerender } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(2);

      await expect(onLoadSuccessPromise).resolves.toMatchObject([desiredLoadedPage]);

      const { func: onLoadSuccess2, promise: onLoadSuccessPromise2 } = makeAsyncCallback();

      await rerender(<Page onLoadSuccess={onLoadSuccess2} pageIndex={1} />, {
        linkService,
        pdf,
      });

      await expect(onLoadSuccessPromise2).resolves.toMatchObject([desiredLoadedPage2]);
    });

    it('throws an error when placed outside Document without pdf prop passed', async () => {
      muteConsole();

      await expect(render(<Page pageIndex={0} />)).rejects.toThrowError(
        'Invariant failed: Attempted to load a page, but no document was specified. Wrap <Page /> in a <Document /> or pass explicit `pdf` prop.',
      );

      restoreConsole();
    });
  });

  describe('rendering', () => {
    it('applies className to its wrapper when given a string', async () => {
      const className = 'testClassName';

      const { container } = await renderWithContext(<Page className={className} pageIndex={0} />, {
        linkService,
        pdf,
      });

      const wrapper = container.querySelector('.react-pdf__Page');

      expect(wrapper).toHaveClass(className);
    });

    it('passes container element to inputRef properly', async () => {
      const inputRef = createRef<HTMLDivElement>();

      await renderWithContext(<Page inputRef={inputRef} pageIndex={1} />, {
        linkService,
        pdf: silentlyFailingPdf,
      });

      expect(inputRef.current).toBeInstanceOf(HTMLDivElement);
    });

    it('applies no-data class to its wrapper when given neither pageIndex nor pageNumber', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Page />, {
        linkService,
        pdf,
      });

      const wrapper = container.querySelector('.react-pdf__Page');

      expect(wrapper).toHaveClass('react-pdf__Page--no-data');

      restoreConsole();
    });

    it('applies loading class to its wrapper when loading a page', async () => {
      const { container } = await renderWithContext(<Page pageIndex={0} />, {
        linkService,
        pdf: createPdfThatNeverLoads(),
      });

      const wrapper = container.querySelector('.react-pdf__Page');

      expect(wrapper).toHaveClass('react-pdf__Page--loading');
    });

    it('applies error class to its wrapper when failed to load a page', async () => {
      const { func: onLoadError, promise: onLoadErrorPromise } = makeAsyncCallback();

      muteConsole();

      const { container } = await renderWithContext(
        <Page onLoadError={onLoadError} pageIndex={0} />,
        {
          linkService,
          pdf: failingPdf,
        },
      );

      await onLoadErrorPromise;

      const wrapper = container.querySelector('.react-pdf__Page');

      expect(wrapper).toHaveClass('react-pdf__Page--error');

      restoreConsole();
    });

    it('passes canvas element to Canvas properly', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const canvasRef = createRef<HTMLCanvasElement>();

      const { container } = await renderWithContext(
        <Page canvasRef={canvasRef} onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Page__canvas');

      expect(canvasRef.current).toBe(pageCanvas);
    });

    it('renders "No page specified." when given neither pageIndex nor pageNumber', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Page />, {
        linkService,
        pdf,
      });

      const noData = container.querySelector('.react-pdf__message');

      expect(noData).toBeInTheDocument();
      expect(noData).toHaveTextContent('No page specified.');

      restoreConsole();
    });

    it('renders custom no data message when given nothing and noData is given', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Page noData="Nothing here" />, {
        linkService,
        pdf,
      });

      const noData = container.querySelector('.react-pdf__message');

      expect(noData).toBeInTheDocument();
      expect(noData).toHaveTextContent('Nothing here');

      restoreConsole();
    });

    it('renders custom no data message when given nothing and noData is given as a function', async () => {
      muteConsole();

      const { container } = await renderWithContext(<Page noData={() => 'Nothing here'} />, {
        linkService,
        pdf,
      });

      const noData = container.querySelector('.react-pdf__message');

      expect(noData).toBeInTheDocument();
      expect(noData).toHaveTextContent('Nothing here');

      restoreConsole();
    });

    it('renders "Loading page…" when loading a page', async () => {
      await renderWithContext(<Page pageIndex={0} />, {
        linkService,
        pdf: createPdfThatNeverLoads(),
      });

      const loading = page.getByText('Loading page…');

      expect(loading).toBeInTheDocument();
    });

    it('renders custom loading message when loading a page and loading prop is given', async () => {
      await renderWithContext(<Page loading="Loading" pageIndex={0} />, {
        linkService,
        pdf: createPdfThatNeverLoads(),
      });

      const loading = page.getByText('Loading', { exact: true });

      expect(loading).toBeInTheDocument();
    });

    it('renders custom loading message when loading a page and loading prop is given as a function', async () => {
      await renderWithContext(<Page loading={() => 'Loading'} pageIndex={0} />, {
        linkService,
        pdf: createPdfThatNeverLoads(),
      });

      const loading = page.getByText('Loading', { exact: true });

      expect(loading).toBeInTheDocument();
    });

    it('ignores pageIndex when given pageIndex and pageNumber', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={1} pageNumber={1} />, {
        linkService,
        pdf,
      });

      expect.assertions(1);

      const [page] = await onLoadSuccessPromise;

      expect(page).toMatchObject(desiredLoadedPage);
    });

    it('requests page to be rendered with default rotation when given nothing', async () => {
      const { func: onRenderSuccess, promise: onRenderSuccessPromise } =
        makeAsyncCallback<[PageCallback]>();

      const { container } = await renderWithContext(
        <Page onRenderSuccess={onRenderSuccess} pageIndex={0} />,
        {
          linkService,
          pdf,
        },
      );

      const [page] = await onRenderSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Page__canvas');
      invariant(pageCanvas);

      const { width, height } = window.getComputedStyle(pageCanvas);

      const viewport = page.getViewport({ scale: 1 });

      // Expect the canvas layer not to be rotated
      expect(Number.parseInt(width, 10)).toBe(Math.floor(viewport.width));
      expect(Number.parseInt(height, 10)).toBe(Math.floor(viewport.height));
    });

    it('requests page to be rendered with given rotation when given rotate prop', async () => {
      const { func: onRenderSuccess, promise: onRenderSuccessPromise } =
        makeAsyncCallback<[PageCallback]>();
      const rotate = 90;

      const { container } = await renderWithContext(
        <Page onRenderSuccess={onRenderSuccess} pageIndex={0} rotate={rotate} />,
        {
          linkService,
          pdf,
        },
      );

      const [page] = await onRenderSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Page__canvas');
      invariant(pageCanvas);

      const { width, height } = window.getComputedStyle(pageCanvas);

      const viewport = page.getViewport({ scale: 1, rotation: rotate });

      // Expect the canvas layer to be rotated
      expect(Number.parseInt(width, 10)).toBe(Math.floor(viewport.width));
      expect(Number.parseInt(height, 10)).toBe(Math.floor(viewport.height));
    });

    it('requests page to be rendered in canvas mode by default', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Page__canvas');

      expect(pageCanvas).toBeInTheDocument();
    });

    it('requests page not to be rendered when given renderMode = "none"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} renderMode="none" />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Page__canvas');

      expect(pageCanvas).not.toBeInTheDocument();
    });

    it('requests page to be rendered in canvas mode when given renderMode = "canvas"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} renderMode="canvas" />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const pageCanvas = container.querySelector('.react-pdf__Page__canvas');

      expect(pageCanvas).toBeInTheDocument();
    });

    it('requests page to be rendered in custom mode when given renderMode = "custom"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      function CustomRenderer() {
        return <div className="custom-renderer" />;
      }

      const { container } = await renderWithContext(
        <Page
          customRenderer={CustomRenderer}
          onLoadSuccess={onLoadSuccess}
          pageIndex={0}
          renderMode="custom"
        />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const customRenderer = container.querySelector('.custom-renderer');

      expect(customRenderer).toBeInTheDocument();
    });

    it('requests text content to be rendered by default', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const textLayer = container.querySelector('.react-pdf__Page__textContent');

      expect(textLayer).toBeInTheDocument();
    });

    it('requests text content to be rendered when given renderTextLayer = true', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} renderTextLayer />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const textLayer = container.querySelector('.react-pdf__Page__textContent');

      expect(textLayer).toBeInTheDocument();
    });

    it('does not request text content to be rendered when given renderTextLayer = false', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} renderTextLayer={false} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const textLayer = container.querySelector('.react-pdf__Page__textContent');

      expect(textLayer).not.toBeInTheDocument();
    });

    it('renders TextLayer when given renderMode = "canvas"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} renderMode="canvas" renderTextLayer />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const textLayer = container.querySelector('.react-pdf__Page__textContent');

      expect(textLayer).toBeInTheDocument();
    });

    it('renders TextLayer when given renderMode = "custom"', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      function CustomRenderer() {
        return <div className="custom-renderer" />;
      }

      const { container } = await renderWithContext(
        <Page
          customRenderer={CustomRenderer}
          onLoadSuccess={onLoadSuccess}
          pageIndex={0}
          renderMode="custom"
          renderTextLayer
        />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const textLayer = container.querySelector('.react-pdf__Page__textContent');

      expect(textLayer).toBeInTheDocument();
    });

    it('requests annotations to be rendered by default', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const annotationLayer = container.querySelector('.react-pdf__Page__annotations');

      expect(annotationLayer).toBeInTheDocument();
    });

    it('requests annotations to be rendered when given renderAnnotationLayer = true', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} renderAnnotationLayer />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const annotationLayer = container.querySelector('.react-pdf__Page__annotations');

      expect(annotationLayer).toBeInTheDocument();
    });

    it('does not request annotations to be rendered when given renderAnnotationLayer = false', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      const { container } = await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0} renderAnnotationLayer={false} />,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const annotationLayer = container.querySelector('.react-pdf__Page__annotations');

      expect(annotationLayer).not.toBeInTheDocument();
    });

    it('supports function as children', async () => {
      const { func: onLoadSuccess, promise: onLoadSuccessPromise } = makeAsyncCallback();

      await renderWithContext(
        <Page onLoadSuccess={onLoadSuccess} pageIndex={0}>
          {({ page }) => <p>{`Page ${page.pageNumber}`}</p>}
        </Page>,
        {
          linkService,
          pdf,
        },
      );

      expect.assertions(1);

      await onLoadSuccessPromise;

      const child = page.getByText('Page 1');

      expect(child).toBeInTheDocument();
    });
  });

  it('requests page to be rendered without forms by default', async () => {
    const { func: onRenderAnnotationLayerSuccess, promise: onRenderAnnotationLayerSuccessPromise } =
      makeAsyncCallback();

    const { container } = await renderWithContext(
      <Page
        onRenderAnnotationLayerSuccess={onRenderAnnotationLayerSuccess}
        pageIndex={0}
        renderMode="none"
      />,
      {
        linkService,
        pdf: pdf4,
      },
    );

    expect.assertions(1);

    await onRenderAnnotationLayerSuccessPromise;

    const textWidgetAnnotation = container.querySelector('.textWidgetAnnotation');

    expect(textWidgetAnnotation).toBeFalsy();
  });

  it('requests page to be rendered with forms given renderForms = true', async () => {
    const { func: onRenderAnnotationLayerSuccess, promise: onRenderAnnotationLayerSuccessPromise } =
      makeAsyncCallback();

    const { container } = await renderWithContext(
      <Page
        onRenderAnnotationLayerSuccess={onRenderAnnotationLayerSuccess}
        pageIndex={0}
        renderForms
        renderMode="none"
      />,
      {
        linkService,
        pdf: pdf4,
      },
    );

    expect.assertions(1);

    await onRenderAnnotationLayerSuccessPromise;

    const textWidgetAnnotation = container.querySelector('.textWidgetAnnotation');

    expect(textWidgetAnnotation).toBeTruthy();
  });

  it('attaches form field appearances to the annotation layer given renderForms = true', async () => {
    const { func: onRenderSuccess, promise: onRenderSuccessPromise } = makeAsyncCallback();

    const { container } = await renderWithContext(
      <Page onRenderSuccess={onRenderSuccess} pageIndex={0} renderForms />,
      {
        linkService,
        pdf: pdf4,
      },
    );

    await onRenderSuccessPromise;

    await expect
      .poll(() => container.querySelector('.buttonWidgetAnnotation canvas.annotationContent'))
      .toBeTruthy();
  });

  it('keeps form field appearances when the annotation layer rerenders', async () => {
    const { func: onRenderAnnotationLayerSuccess, promise: onRenderAnnotationLayerSuccessPromise } =
      makeAsyncCallback();

    const { container, rerender } = await renderWithContext(
      <Page filterAnnotations={({ annotations }) => annotations} pageIndex={0} renderForms />,
      { linkService, pdf: pdf4 },
    );

    const selector = '.checkBox:has(input:checked) canvas[data-canvas-name="checked"]';

    await expect.poll(() => container.querySelector(selector)).toBeVisible();

    await rerender(
      <Page
        filterAnnotations={({ annotations }) => annotations}
        onRenderAnnotationLayerSuccess={onRenderAnnotationLayerSuccess}
        pageIndex={0}
        renderForms
      />,
    );

    await onRenderAnnotationLayerSuccessPromise;

    expect(container.querySelector(selector)).toBeVisible();
  });

  it('shows a checkmark without a page canvas', async () => {
    const { func: onRenderAnnotationLayerSuccess, promise: onRenderAnnotationLayerSuccessPromise } =
      makeAsyncCallback();

    const { container } = await renderWithContext(
      <Page
        onRenderAnnotationLayerSuccess={onRenderAnnotationLayerSuccess}
        pageIndex={0}
        renderForms
        renderMode="none"
      />,
      { linkService, pdf: pdf4 },
    );

    await onRenderAnnotationLayerSuccessPromise;

    const checkbox = container.querySelector<HTMLInputElement>('.checkBox input:not(:checked)');
    invariant(checkbox);

    checkbox.click();

    expect(checkbox).toBeChecked();
    expect(getComputedStyle(checkbox, '::before').content).toBe('""');
  });

  it('shows read-only text fields without a page canvas', async () => {
    const { func: onRenderAnnotationLayerSuccess, promise: onRenderAnnotationLayerSuccessPromise } =
      makeAsyncCallback();

    const { container } = await renderWithContext(
      <Page
        // PDF.js gives read-only text fields their own canvas
        filterAnnotations={({ annotations }) =>
          annotations.map((annotation) =>
            'fieldType' in annotation && annotation.fieldType === 'Tx'
              ? { ...annotation, hasOwnCanvas: true, readOnly: true }
              : annotation,
          )
        }
        onRenderAnnotationLayerSuccess={onRenderAnnotationLayerSuccess}
        pageIndex={0}
        renderForms
        renderMode="none"
      />,
      { linkService, pdf: pdf4 },
    );

    await onRenderAnnotationLayerSuccessPromise;

    expect(container.querySelector('.textWidgetAnnotation.hasOwnCanvas input')).toBeVisible();
  });

  it('requests page to be rendered at its original size given nothing', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();

    await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={0} />, {
      linkService,
      pdf,
    });

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toEqual(page.originalWidth);
  });

  it('requests page to be rendered with a proper scale when given scale', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const scale = 1.5;

    await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={0} scale={scale} />, {
      linkService,
      pdf,
    });

    expect.assertions(1);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toEqual(page.originalWidth * scale);
  });

  it('requests page to be rendered with a proper scale when given width', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();
    const width = 600;

    await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={0} width={width} />, {
      linkService,
      pdf,
    });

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
      <Page onLoadSuccess={onLoadSuccess} pageIndex={0} scale={scale} width={width} />,
      {
        linkService,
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

    await renderWithContext(<Page height={height} onLoadSuccess={onLoadSuccess} pageIndex={0} />, {
      linkService,
      pdf,
    });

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
      <Page height={height} onLoadSuccess={onLoadSuccess} pageIndex={0} scale={scale} />,
      {
        linkService,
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
      <Page height={height} onLoadSuccess={onLoadSuccess} pageIndex={0} width={width} />,
      {
        linkService,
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
      <Page
        height={height}
        onLoadSuccess={onLoadSuccess}
        pageIndex={0}
        scale={scale}
        width={width}
      />,
      {
        linkService,
        pdf,
      },
    );

    expect.assertions(2);

    const [page] = await onLoadSuccessPromise;

    expect(page.width).toBeCloseTo(width * scale);
    // Expect proportions to be correct even though invalid height was provided
    expect(page.height).toEqual(page.originalHeight * (page.width / page.originalWidth));
  });

  it('calls onClick callback when clicked a page (sample of mouse events family)', async () => {
    const onClick = vi.fn();

    const { container } = await renderWithContext(<Page onClick={onClick} />, {
      linkService,
      pdf,
    });

    const page = container.querySelector('.react-pdf__Page');
    invariant(page);

    await userEvent.click(page);

    expect(onClick).toHaveBeenCalled();
  });

  function triggerTouchStart(element: HTMLElement) {
    element.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true }));
  }

  it('calls onTouchStart callback when touched a page (sample of touch events family)', async () => {
    const onTouchStart = vi.fn();

    const { container } = await renderWithContext(<Page onTouchStart={onTouchStart} />, {
      linkService,
      pdf,
    });

    const page = container.querySelector<HTMLDivElement>('.react-pdf__Page');
    invariant(page);

    triggerTouchStart(page);

    expect(onTouchStart).toHaveBeenCalled();
  });

  it('handles rotated page dimensions correctly in onLoadPage callback', async () => {
    const { func: onLoadSuccess, promise: onLoadSuccessPromise } =
      makeAsyncCallback<[PageCallback]>();

    const { func: onLoadSuccess2, promise: onLoadSuccessPromise2 } =
      makeAsyncCallback<[PageCallback]>();

    await renderWithContext(<Page onLoadSuccess={onLoadSuccess} pageIndex={0} />, {
      linkService,
      pdf: pdf5,
    });

    await renderWithContext(<Page onLoadSuccess={onLoadSuccess2} pageIndex={1} />, {
      linkService,
      pdf: pdf5,
    });

    const [page1] = await onLoadSuccessPromise;
    const [page2] = await onLoadSuccessPromise2;

    expect(page1.width).toEqual(page2.height);
    expect(page1.height).toEqual(page2.width);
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

    function renderPage(pdf: PDFDocumentProxy, pageNumber = 1): React.ReactNode {
      return (
        <Page
          pageNumber={pageNumber}
          pdf={pdf}
          renderAnnotationLayer={false}
          renderMode="none"
          renderTextLayer={false}
        >
          {({ page }) => <p>Page {page.pageNumber} ready</p>}
        </Page>
      );
    }

    it('shows the nearest fallback while a page loads, then reveals the page', async () => {
      const pdf = await loadDocument();
      const pending = createDeferred<PDFPageProxy>();
      const getPage = vi.spyOn(pdf, 'getPage').mockReturnValue(pending.promise);

      await render(
        <Suspense fallback={<p>Outer loader</p>}>
          <p>Document ready</p>
          <Suspense fallback={<p>Page loader</p>}>{renderPage(pdf)}</Suspense>
        </Suspense>,
      );

      await expect.element(page.getByText('Document ready')).toBeVisible();
      await expect.element(page.getByText('Page loader')).toBeVisible();

      pending.resolve(loadedPage);

      await expect.element(page.getByText('Page 1 ready')).toBeVisible();
      expect(getPage).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('inherits the document opt-out setting', async () => {
      const pdf = await loadDocument();
      vi.spyOn(pdf, 'getPage').mockReturnValue(new Promise(() => {}));

      await render(
        <Document file={pdfFile.arrayBuffer} suspense={false}>
          <Page loading="Inherited placeholder" pageNumber={1} pdf={pdf} />
        </Document>,
      );

      await expect.element(page.getByText('Inherited placeholder')).toBeVisible();
    });

    it('lets a page opt back into Suspense inside an opted-out document', async () => {
      const pdf = await loadDocument();
      vi.spyOn(pdf, 'getPage').mockReturnValue(new Promise(() => {}));

      await render(
        <Document file={pdfFile.arrayBuffer} suspense={false}>
          <Suspense fallback={<p>Page boundary</p>}>
            <Page pageNumber={1} pdf={pdf} suspense />
          </Suspense>
        </Document>,
      );

      await expect.element(page.getByText('Page boundary')).toBeVisible();
    });

    it('sends page failures to the nearest boundary with the original error', async () => {
      const pdf = await loadDocument();
      const pending = createDeferred<PDFPageProxy>();
      const error = new Error('Cannot load this page');
      const onError = vi.fn();
      vi.spyOn(pdf, 'getPage').mockReturnValue(pending.promise);

      await render(
        <ErrorBoundary fallbackRender={renderError} onError={onError}>
          <Suspense fallback={<p>Page loader</p>}>{renderPage(pdf)}</Suspense>
        </ErrorBoundary>,
      );

      pending.reject(error);

      await expect.element(page.getByRole('alert')).toHaveTextContent(error.message);
      expect(onError).toHaveBeenCalledExactlyOnceWith(error, expect.any(Object));
    });

    it('keeps the previous page visible during a transition', async () => {
      const pdf = await loadDocument();
      const firstPage = await pdf.getPage(1);
      const secondPage = await pdf.getPage(2);
      const pending = createDeferred<PDFPageProxy>();
      vi.spyOn(pdf, 'getPage').mockImplementation((number) =>
        number === 1 ? Promise.resolve(firstPage) : pending.promise,
      );

      function Viewer() {
        const [pageNumber, setPageNumber] = useState(1);

        return (
          <>
            <button onClick={() => startTransition(() => setPageNumber(2))} type="button">
              Next page
            </button>
            <Suspense fallback={<p>Page loader</p>}>{renderPage(pdf, pageNumber)}</Suspense>
          </>
        );
      }

      await render(<Viewer />);
      await expect.element(page.getByText('Page 1 ready')).toBeVisible();
      await page.getByRole('button', { name: 'Next page' }).click();
      await expect.element(page.getByText('Page 1 ready')).toBeVisible();

      pending.resolve(secondPage);

      await expect.element(page.getByText('Page 2 ready')).toBeVisible();
    });

    it('reuses loaded page data without showing the fallback when revisiting a page', async () => {
      const pdf = await loadDocument();
      const getPage = vi.spyOn(pdf, 'getPage');
      const onLoading = vi.fn();

      function Loading() {
        useEffect(() => {
          onLoading();
        }, []);

        return <p>Page loader</p>;
      }

      const { rerender } = await render(
        <Suspense fallback={<Loading />}>{renderPage(pdf, 1)}</Suspense>,
      );

      await expect.element(page.getByText('Page 1 ready')).toBeVisible();
      await rerender(<Suspense fallback={<Loading />}>{renderPage(pdf, 2)}</Suspense>);
      await expect.element(page.getByText('Page 2 ready')).toBeVisible();

      onLoading.mockClear();

      await rerender(<Suspense fallback={<Loading />}>{renderPage(pdf, 1)}</Suspense>);
      await expect.element(page.getByText('Page 1 ready')).toBeVisible();

      expect(onLoading).not.toHaveBeenCalled();
      expect(getPage).toHaveBeenCalledTimes(2);
      expect(getPage).toHaveBeenNthCalledWith(1, 1);
      expect(getPage).toHaveBeenNthCalledWith(2, 2);
    });

    it('reveals page data while canvas rendering is still pending', async () => {
      const pdf = await loadDocument();
      const pdfPage = await pdf.getPage(1);
      const pending = createDeferred<void>();
      const onRenderSuccess = vi.fn();
      vi.spyOn(pdfPage, 'render').mockImplementation(
        () =>
          ({
            promise: pending.promise,
            cancel: vi.fn(),
          }) as unknown as ReturnType<PDFPageProxy['render']>,
      );

      await render(
        <Suspense fallback={<p>Page loader</p>}>
          <Page
            onRenderSuccess={onRenderSuccess}
            pageNumber={1}
            pdf={pdf}
            renderAnnotationLayer={false}
            renderTextLayer={false}
          >
            <p>Page data ready</p>
          </Page>
        </Suspense>,
      );

      await expect.element(page.getByText('Page data ready')).toBeVisible();
      expect(onRenderSuccess).not.toHaveBeenCalled();

      pending.resolve();

      await expect.poll(() => onRenderSuccess).toHaveBeenCalledOnce();
    });
  });
});
