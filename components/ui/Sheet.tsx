'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { lockScroll } from '@/lib/scroll';

/** Modal panel for detail that would otherwise crowd the page. Built on <dialog>, so focus and Escape just work. */
export default function Sheet({ open, onClose, title, wide = false, children }: { open: boolean; onClose: () => void; title: string; wide?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    d.showModal();
    const release = lockScroll();
    return () => {
      d.close();
      release();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={`sheet ${wide ? 'sheet-wide' : ''}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && (
        <div className="sheet-body" data-lenis-prevent>
          <header>
            <h3>{title}</h3>
            <button type="button" onClick={onClose} aria-label="Close" className="round-btn">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
