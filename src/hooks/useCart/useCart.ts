import { useCallback, useState } from "react";
import type { EditorView } from "@/shop/cart/editor";

export default function useCart(initial: EditorView) {
  const [view, setView] = useState(initial);
  const [saving, setSaving] = useState(0);
  const [failed, setFailed] = useState(false);

  const sync = useCallback((next: EditorView) => {
    setView((previous) => (next.saved >= previous.saved ? next : previous));
  }, []);

  async function save(change: Promise<EditorView>) {
    setSaving((count) => count + 1);
    try {
      const next = await change;
      sync(next);
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setSaving((count) => count - 1);
    }
  }

  return { view, save, sync, saving: saving > 0, failed };
}
