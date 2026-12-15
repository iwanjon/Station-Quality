import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import {
  WAVEFORM_VIEWER_ORIGIN,
  WAVEFORM_VIEWER_URL,
  toWaveformMode,
  type HostMessage,
  type WaveformViewerMessage,
} from '../config/microFrontends';

// After the viewer page has loaded, how long to wait for its first message
// before showing it anyway (for example a viewer without the bridge set up).
const READY_TIMEOUT_MS = 10000;

type ViewerStatus = 'checking' | 'loading' | 'ready' | 'down';

// Shows the Interactive Waveform Viewer (a separate app) inside this app.
// The mode (FDSN or Local File) lives in this page's URL, ?mode=fdsn|local,
// and is kept in step with the viewer through postMessage.
//
// Only this page depends on the viewer. When the viewer is not running, this
// page says so; the rest of Station Quality is not affected.
const WaveformViewer = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = toWaveformMode(searchParams.get('mode'));

  // The iframe address is set when it loads. Later mode changes are sent as
  // messages, so the viewer keeps its loaded waveforms instead of reloading.
  const [initialMode, setInitialMode] = useState(mode);
  const viewerModeRef = useRef(initialMode);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [status, setStatus] = useState<ViewerStatus>('checking');
  // Changing this key runs the check again and gives a fresh iframe (Retry).
  const [attempt, setAttempt] = useState(0);

  const src = `${WAVEFORM_VIEWER_URL}/?mode=${initialMode}`;

  // 1. Is the viewer's server running? A stopped server refuses the
  //    connection at once, so the user is not left waiting.
  useEffect(() => {
    if (!WAVEFORM_VIEWER_URL) return;

    let cancelled = false; // the user left the page or pressed Retry
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READY_TIMEOUT_MS);

    // no-cors: we only need to know whether the server answers at all.
    fetch(src, { mode: 'no-cors', cache: 'no-store', signal: controller.signal })
      .then(() => !cancelled && setStatus('loading'))
      .catch(() => !cancelled && setStatus('down'))
      .finally(() => clearTimeout(timer));

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, src]);

  // 2. While loading, show the viewer anyway if it never says hello.
  useEffect(() => {
    if (status !== 'loading') return;

    const timer = setTimeout(() => setStatus('ready'), READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [status]);

  // Viewer -> host: the viewer started (first message) or switched tabs.
  useEffect(() => {
    const handleMessage = (event: MessageEvent<WaveformViewerMessage>) => {
      if (event.origin !== WAVEFORM_VIEWER_ORIGIN) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.source !== 'waveform-viewer') return;
      if (event.data.type !== 'mode-changed') return;

      setStatus('ready');

      const viewerMode = toWaveformMode(event.data.mode);
      viewerModeRef.current = viewerMode;

      if (viewerMode !== toWaveformMode(searchParams.get('mode'))) {
        setSearchParams({ mode: viewerMode });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [searchParams, setSearchParams]);

  // Host -> viewer: the sidebar or the Back button changed the mode.
  useEffect(() => {
    const viewerWindow = iframeRef.current?.contentWindow;
    if (status !== 'ready' || !viewerWindow) return;
    if (mode === viewerModeRef.current) return;

    const message: HostMessage = {
      source: 'station-quality',
      type: 'set-mode',
      mode,
    };
    viewerWindow.postMessage(message, WAVEFORM_VIEWER_ORIGIN);
    viewerModeRef.current = mode;
  }, [mode, status]);

  const retry = () => {
    // Start the new frame in the mode the user is on now.
    setInitialMode(mode);
    viewerModeRef.current = mode;
    setStatus('checking');
    setAttempt((value) => value + 1);
  };

  if (!WAVEFORM_VIEWER_URL) {
    return (
      <MainLayout>
        <p className="text-gray-700">
          The waveform viewer is not configured. Set VITE_WAVEFORM_VIEWER_URL
          in client/.env and restart the client.
        </p>
      </MainLayout>
    );
  }

  return (
    <MainLayout className="ml-16 min-w-0 bg-gray-100">
      <div className="relative h-[calc(100vh-3rem)]">
        {(status === 'checking' || status === 'loading') && (
          <div className="absolute inset-0 flex items-center justify-center text-gray-600">
            Loading waveform viewer...
          </div>
        )}

        {status === 'down' && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-md rounded-lg bg-white p-6 text-center shadow">
              <h2 className="text-lg font-semibold text-gray-800">
                Waveform viewer is not running
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Could not reach {WAVEFORM_VIEWER_URL}. Start the waveform
                viewer and try again. The rest of Station Quality works as
                usual.
              </p>
              <div className="mt-4 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={retry}
                  className="rounded-lg bg-gray-800 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
                >
                  Retry
                </button>
                <a
                  href={src}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  Open in new tab
                </a>
              </div>
            </div>
          </div>
        )}

        {/* The frame loads behind the message and is shown once the viewer
            has started, so a browser error page never shows. */}
        {status !== 'checking' && status !== 'down' && (
          <iframe
            key={attempt}
            ref={iframeRef}
            src={src}
            title="Interactive Waveform Viewer"
            className={`h-full w-full border-0 ${
              status === 'ready' ? '' : 'invisible'
            }`}
          />
        )}
      </div>
    </MainLayout>
  );
};

export default WaveformViewer;
