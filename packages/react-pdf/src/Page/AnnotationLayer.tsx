'use client';

import { useEffect, useMemo, useRef } from 'react';
import clsx from 'clsx';
import makeCancellable from 'make-cancellable-promise';
import * as pdfjs from 'pdfjs-dist';
import invariant from 'tiny-invariant';
import warning from 'warning';

import useDocumentContext from '../shared/hooks/useDocumentContext.js';
import useErrorBoundaryReporter from '../shared/hooks/useErrorBoundaryReporter.js';
import usePageContext from '../shared/hooks/usePageContext.js';
import useResolver from '../shared/hooks/useResolver.js';

import { cancelRunningTask, isAbortException } from '../shared/utils.js';

import type { AnnotationLayerParameters } from 'pdfjs-dist/types/src/display/annotation_layer.js';
import type { Annotations } from '../shared/types.js';

export default function AnnotationLayer(): React.ReactElement {
  const documentContext = useDocumentContext();
  const pageContext = usePageContext();

  invariant(pageContext, 'Unable to find Page context.');

  const mergedProps = { ...documentContext, ...pageContext };
  const {
    _annotationCanvasMap: annotationCanvasMap = null,
    _refreshCanvasesRef: refreshCanvasesRef,
    filterAnnotations,
    imageResourcesPath,
    linkService,
    onGetAnnotationsError: onGetAnnotationsErrorProps,
    onGetAnnotationsSuccess: onGetAnnotationsSuccessProps,
    onRenderAnnotationLayerError: onRenderAnnotationLayerErrorProps,
    onRenderAnnotationLayerSuccess: onRenderAnnotationLayerSuccessProps,
    page,
    pdf,
    renderForms,
    rotate,
    scale = 1,
    suspense = true,
  } = mergedProps;

  invariant(
    pdf,
    'Attempted to load page annotations, but no document was specified. Wrap <Page /> in a <Document /> or pass explicit `pdf` prop.',
  );
  const reportError = useErrorBoundaryReporter(suspense);

  invariant(page, 'Attempted to load page annotations, but no page was specified.');
  invariant(linkService, 'Attempted to load page annotations, but no linkService was specified.');

  const [annotationsState, annotationsDispatch] = useResolver<Annotations>(page);
  const { value: annotations, error: annotationsError } = annotationsState;
  const layerElement = useRef<HTMLDivElement>(null);

  warning(
    Number.parseInt(
      window.getComputedStyle(document.body).getPropertyValue('--react-pdf-annotation-layer'),
      10,
    ) === 1,
    'AnnotationLayer styles not found. Read more: https://github.com/wojtekmaj/react-pdf#support-for-annotations',
  );

  function onLoadSuccess() {
    if (!annotations) {
      // Impossible, but TypeScript doesn't know that
      return;
    }

    if (onGetAnnotationsSuccessProps) {
      onGetAnnotationsSuccessProps(annotations);
    }
  }

  function onLoadError() {
    if (!annotationsError) {
      // Impossible, but TypeScript doesn't know that
      return;
    }

    warning(false, annotationsError.toString());

    if (onGetAnnotationsErrorProps) {
      onGetAnnotationsErrorProps(annotationsError);
    }
  }

  useEffect(
    function loadAnnotations() {
      if (!page) {
        return;
      }

      const cancellable = makeCancellable(page.getAnnotations());
      const runningTask = cancellable;

      cancellable.promise
        .then((nextAnnotations) => {
          annotationsDispatch({ type: 'RESOLVE', value: nextAnnotations });
        })
        .catch((error) => {
          annotationsDispatch({ type: 'REJECT', error });
        });

      return () => {
        cancelRunningTask(runningTask);
      };
    },
    [annotationsDispatch, page],
  );

  useEffect(() => {
    if (annotations === undefined) {
      return;
    }

    if (annotations === false) {
      onLoadError();
      return;
    }

    onLoadSuccess();
  }, [annotations]);

  useEffect(() => {
    if (suspense && annotationsError) {
      reportError(annotationsError);
    }
  }, [annotationsError, reportError, suspense]);

  function onRenderSuccess() {
    if (onRenderAnnotationLayerSuccessProps) {
      onRenderAnnotationLayerSuccessProps();
    }
  }

  function onRenderError(error: unknown) {
    if (error instanceof Error && isAbortException(error)) {
      return;
    }

    warning(false, `${error}`);

    if (onRenderAnnotationLayerErrorProps) {
      onRenderAnnotationLayerErrorProps(error);
    }

    reportError(error);
  }

  const viewport = useMemo(
    () => page.getViewport({ scale, rotation: rotate }),
    [page, rotate, scale],
  );

  useEffect(
    function renderAnnotationLayer() {
      if (!pdf || !page || !linkService || !annotations) {
        return;
      }

      const { current: layer } = layerElement;

      if (!layer) {
        return;
      }

      const clonedViewport = viewport.clone({ dontFlip: true });

      // PDF.js removes attached canvases from the map, so each layer needs its own copy
      const layerCanvases = annotationCanvasMap ? new Map(annotationCanvasMap) : null;

      const annotationLayerParameters = {
        accessibilityManager: null, // TODO: Implement this
        annotationCanvasMap: layerCanvases,
        annotationEditorUIManager: null, // TODO: Implement this
        annotationStorage: pdf.annotationStorage,
        commentManager: null, // TODO: Implement this
        div: layer,
        linkService,
        page,
        structTreeLayer: null, // TODO: Implement this
        viewport: clonedViewport,
      };

      const renderParameters: AnnotationLayerParameters = {
        annotations: filterAnnotations ? filterAnnotations({ annotations }) : annotations,
        annotationStorage: pdf.annotationStorage,
        div: layer,
        imageResourcesPath,
        linkService,
        page,
        renderForms,
        viewport: clonedViewport,
      };

      layer.innerHTML = '';

      const annotationLayer = new pdfjs.AnnotationLayer(annotationLayerParameters);

      if (refreshCanvasesRef && layerCanvases && annotationCanvasMap) {
        refreshCanvasesRef.current = () => {
          for (const [id, canvas] of annotationCanvasMap) {
            layerCanvases.set(id, canvas);
          }

          annotationLayer.refreshCanvases();
        };
      }

      const cancellable = makeCancellable(annotationLayer.render(renderParameters));
      const runningTask = cancellable;

      cancellable.promise.then(onRenderSuccess).catch(onRenderError);

      return () => {
        if (refreshCanvasesRef) {
          refreshCanvasesRef.current = null;
        }

        cancelRunningTask(runningTask);
      };
    },
    [
      annotationCanvasMap,
      refreshCanvasesRef,
      annotations,
      filterAnnotations,
      imageResourcesPath,
      linkService,
      page,
      pdf,
      renderForms,
      suspense,
      viewport,
    ],
  );

  return (
    <div className={clsx('react-pdf__Page__annotations', 'annotationLayer')} ref={layerElement} />
  );
}
