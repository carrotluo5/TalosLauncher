// Match object-fit: cover and object-position: center on the single hero image/video.
export function centerCrop(width: number, height: number, targetWidth: number, targetHeight: number) {
  const scale = Math.max(targetWidth / width, targetHeight / height);
  const cropWidth = targetWidth / scale;
  const cropHeight = targetHeight / scale;
  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  };
}

// Build one small texture from the actual artwork, before compositing controls.
// A hover never reads back pixels from the WebView or invalidates this texture.
const downsample = 6;
const blurPadding = 8;

export function createFrost() {
  const panels = new Set<HTMLCanvasElement>();
  let texture: HTMLCanvasElement | undefined;
  let bounds: DOMRect | undefined;

  function paint(panel: HTMLCanvasElement) {
    const ctx = panel.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, panel.width, panel.height);
    if (!bounds || !texture) return;
    const box = panel.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const texWidth = texture.width - blurPadding * 2;
    const texHeight = texture.height - blurPadding * 2;
    if (texWidth <= 0 || texHeight <= 0) return;
    const sx = texWidth / bounds.width;
    const sy = texHeight / bounds.height;
    ctx.drawImage(texture, blurPadding + (box.left - bounds.left) * sx, blurPadding + (box.top - bounds.top) * sy,
      box.width * sx, box.height * sy, 0, 0, panel.width, panel.height);
  }

  function repaint() {
    if (texture) panels.forEach(paint);
  }

  function clear() {
    texture = undefined;
    bounds = undefined;
    panels.forEach(paint);
  }

  function connect(stage: HTMLDivElement, cover: string) {
    // AnimatePresence can keep the outgoing image mounted during a channel change.
    const findCover = () => Array.from(stage.querySelectorAll('img')).find((img) => img.getAttribute('src') === cover);
    const video = stage.querySelector('video');
    if (!video && !cover) {
      clear();
      return;
    }
    const small = document.createElement('canvas');
    const blurred = document.createElement('canvas');
    let lastFrame = -Infinity;

    function render() {
      if (document.hidden) return;
      const frame = video && !video.error && video.readyState >= 2 ? video : null;
      const image = frame ? undefined : findCover();
      const media = frame ?? image;
      const width = frame?.videoWidth ?? image?.naturalWidth;
      const height = frame?.videoHeight ?? image?.naturalHeight;
      // Keep the previous texture during a channel change until the new artwork loads.
      if (!media || !width || !height || (image && !image.complete)) {
        if ((!video || video.error) && (!cover || image?.complete)) clear();
        return;
      }
      const box = stage.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const w = Math.ceil(box.width / downsample);
      const h = Math.ceil(box.height / downsample);
      const paddedWidth = w + blurPadding * 2;
      const paddedHeight = h + blurPadding * 2;
      if (paddedWidth !== small.width || paddedHeight !== small.height) {
        small.width = blurred.width = paddedWidth;
        small.height = blurred.height = paddedHeight;
      }
      const source = small.getContext('2d');
      const output = blurred.getContext('2d');
      if (!source || !output) return;
      const crop = centerCrop(width, height, box.width, box.height);
      source.clearRect(0, 0, paddedWidth, paddedHeight);
      source.drawImage(media, crop.x, crop.y, crop.width, crop.height, blurPadding, blurPadding, w, h);
      // Clamp border pixels outward so Canvas blur does not fade edge-anchored panels toward transparent black.
      source.drawImage(small, blurPadding, blurPadding, 1, h, 0, blurPadding, blurPadding, h);
      source.drawImage(small, blurPadding + w - 1, blurPadding, 1, h, blurPadding + w, blurPadding, blurPadding, h);
      source.drawImage(small, 0, blurPadding, paddedWidth, 1, 0, 0, paddedWidth, blurPadding);
      source.drawImage(small, 0, blurPadding + h - 1, paddedWidth, 1, 0, blurPadding + h, paddedWidth, blurPadding);
      output.clearRect(0, 0, paddedWidth, paddedHeight);
      output.filter = 'blur(3.5px) saturate(55%)';
      output.drawImage(small, 0, 0);
      texture = blurred;
      bounds = box;
      panels.forEach(paint);
    }

    function onTimeUpdate() {
      const now = performance.now();
      if (now - lastFrame < 125 || video?.paused || !panels.size) return;
      lastFrame = now;
      render();
    }

    const resize = new ResizeObserver(render);
    resize.observe(stage);
    // Use an options object so Node 22 EventTarget.removeEventListener matches capture listeners.
    stage.addEventListener('load', render, { capture: true });
    stage.addEventListener('error', render, { capture: true });
    video?.addEventListener('loadeddata', render);
    video?.addEventListener('timeupdate', onTimeUpdate);
    document.addEventListener('visibilitychange', render);
    // ResizeObserver also delivers the first size for already cached media.
    return () => {
      resize.disconnect();
      stage.removeEventListener('load', render, { capture: true });
      stage.removeEventListener('error', render, { capture: true });
      video?.removeEventListener('loadeddata', render);
      video?.removeEventListener('timeupdate', onTimeUpdate);
      document.removeEventListener('visibilitychange', render);
    };
  }

  function register(panel: HTMLCanvasElement) {
    panels.add(panel);
    const resize = new ResizeObserver(() => {
      panel.width = Math.ceil(panel.clientWidth / downsample);
      panel.height = Math.ceil(panel.clientHeight / downsample);
      paint(panel);
    });
    resize.observe(panel);
    return () => {
      panels.delete(panel);
      resize.disconnect();
    };
  }

  return { register, connect, clear, repaint };
}
