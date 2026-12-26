export type DownloadActionOptions = Readonly<{ isCurrent?: () => boolean }>;

export function assertDownloadCurrent(options?: DownloadActionOptions): void {
  if (options?.isCurrent && !options.isCurrent()) throw new DOMException("Download workspace changed", "AbortError");
}

export function triggerBrowserDownload(url: string, fileName: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
