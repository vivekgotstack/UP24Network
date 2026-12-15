const androidAgent = /(?:^|\s)TheMorningExpressAndroid\/\d+(?:\.\d+)*(?:\s|$)/;

export function isAndroidShell() {
  return typeof navigator !== 'undefined' && androidAgent.test(navigator.userAgent);
}

type ReaderAction = { type: 'share'; title: string; url: string } | { type: 'print'; title: string };

export function openNativeReaderAction(action: ReaderAction): boolean {
  if (!isAndroidShell() || typeof window.Up24Native?.postMessage !== 'function') return false;
  window.Up24Native.postMessage(JSON.stringify(action));
  return true;
}

declare global {
  interface Window {
    Up24Native?: { postMessage: (message: string) => void };
  }
}
