import { useEffect } from "react";
import { api } from "../../services/workspace";
import { adminInbox } from "../../services/api";

export function inboxRequest(admin, endpoint, method = "GET", body, signal) {
  const path = "/project-requests/inbox/" + endpoint;
  return admin ? adminInbox(path, method, body, signal) : api(path, method, body, signal);
}

// A background refresh must never mark an entire conversation as read.
export function useMessageReceipts(container, key, admin, messages, onRead) {
  useEffect(() => {
    const root = container.current;
    if (!root || !key) return;
    let timer;
    let disposed = false;
    const visible = new Set();
    const flush = async () => {
      if (disposed || document.hidden || !document.hasFocus() || !visible.size) return;
      const ids = [...visible].slice(0, 100);
      ids.forEach(id => visible.delete(id));
      try {
        const response = await inboxRequest(admin, key + "/seen", "PATCH", { ids });
        if (!disposed && response.updated) onRead?.();
      } catch {
        // A subsequent poll renders outstanding receipts again.
      }
      if (!disposed && visible.size) timer = setTimeout(flush, 200);
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(flush, 180);
    };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = Number(entry.target.dataset.unreadId);
        if (entry.isIntersecting && entry.intersectionRect.height > 0) visible.add(id);
        else visible.delete(id);
      }
      schedule();
    }, { root });
    root.querySelectorAll("[data-unread-id]").forEach(node => observer.observe(node));
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      disposed = true;
      observer.disconnect();
      clearTimeout(timer);
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [admin, container, key, messages, onRead]);
}

