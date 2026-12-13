import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createFrost } from '../utils/frost';

const FrostContext = createContext<ReturnType<typeof createFrost> | null>(null);

export function StageFrost({ children }: { children: ReactNode }) {
  const [frost] = useState(createFrost);
  return <FrostContext.Provider value={frost}>{children}</FrostContext.Provider>;
}

export function useFrostSource(cover: string, video: string, lowResource: boolean) {
  const frost = useContext(FrostContext);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (lowResource) frost?.clear();
    else if (stage.current) return frost?.connect(stage.current, cover);
  }, [frost, cover, video, lowResource]);
  return stage;
}

// ResizeObserver does not fire for a translation or a sibling moving a panel.
export function useFrostRefresh() {
  return useContext(FrostContext)?.repaint;
}

export function FrostLayer() {
  const frost = useContext(FrostContext);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) return frost?.register(ref.current);
  }, [frost]);
  return <canvas ref={ref} aria-hidden="true" className="hg-frost" />;
}
