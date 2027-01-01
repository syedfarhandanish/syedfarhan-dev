/** Downloads with byte-accurate progress. A dropped connection is retried before giving up. */
export function createDownloads(signal: AbortSignal, changed: () => void) {
  const items: { size: number; got: number }[] = [];
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function read(url: string, item: { size: number; got: number }) {
    // The picture formats are for Next's image optimiser; everything else ignores them
    const res = await fetch(url, { signal, headers: url.startsWith('/_next/image') ? { Accept: 'image/avif,image/webp,*/*' } : undefined });
    if (!res.ok || !res.body) throw new Error(`${url} answered ${res.status}`);
    const reader = res.body.getReader();
    const parts: BlobPart[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value as Uint8Array<ArrayBuffer>);
      got += value.length;
      item.got = Math.min(item.size, got);
      changed();
    }
    item.got = item.size;
    changed();
    return new Blob(parts, { type: res.headers.get('content-type') ?? '' });
  }

  async function start(url: string, size: number) {
    const item = { size, got: 0 };
    items.push(item);
    for (let attempt = 1; ; attempt++) {
      try {
        return await read(url, item);
      } catch (err) {
        if (signal.aborted || attempt === 3) throw err;
        await wait(500 * attempt);
      }
    }
  }

  const asked = new Map<string, Promise<Blob>>();
  return {
    /** Asking twice for the same file returns the same download. @param size expected bytes, for the progress only */
    get(url: string, size: number) {
      let file = asked.get(url);
      if (!file) {
        file = start(url, size);
        // Whoever needs the file hears about a failure; until then it isn't "unhandled"
        file.catch(() => {});
        asked.set(url, file);
      }
      return file;
    },
    /** 0–1 across everything asked for so far. */
    progress() {
      let size = 0;
      let got = 0;
      for (const i of items) {
        size += i.size;
        got += i.got;
      }
      return size ? got / size : 0;
    },
  };
}

export type Downloads = ReturnType<typeof createDownloads>;
