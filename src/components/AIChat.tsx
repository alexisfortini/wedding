"use client";

import React, { useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { MessageSquare } from 'lucide-react';

const AIChatPanel = dynamic(() => import('./AIChatPanel'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="fixed bottom-6 left-[5vw] right-[5vw] md:left-auto md:right-6 w-auto md:w-[400px] h-[600px] max-h-[calc(100dvh-6rem)] bg-surface border border-line shadow-floating rounded-sm flex items-center justify-center z-50 font-sans text-copy text-muted"
    >
      Opening Desert Concierge…
    </div>
  ),
});

export default function AIChat() {
  const [isOpen, setIsOpen] = useState(false);

  const prewarm = useCallback(() => {
    void import('./AIChatPanel');
  }, []);

  if (isOpen) {
    return <AIChatPanel onClose={() => setIsOpen(false)} />;
  }

  return (
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      onMouseEnter={prewarm}
      onFocus={prewarm}
      className="fixed bottom-6 right-6 w-14 h-14 bg-olive text-cream rounded-full flex items-center justify-center shadow-floating hover:bg-charcoal transition-transform duration-200 hover:scale-105 active:scale-95 z-50 cursor-pointer"
      aria-label="Open Desert Concierge"
    >
      <MessageSquare size={24} />
    </button>
  );
}
