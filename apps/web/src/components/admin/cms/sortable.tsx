'use client';

import { cn } from '@cozomia/ui';
import { GripVertical } from 'lucide-react';
import { useState } from 'react';

/**
 * Minimal drag-and-drop reordering (native HTML5 DnD, no dependency). Keyboard and screen-reader
 * users keep the explicit up/down buttons next to each item; this only adds the mouse gesture.
 */
export function useSortable<T>(items: T[], onReorder: (next: T[]) => void) {
  const [from, setFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const itemProps = (i: number) => ({
    onDragOver: (e: React.DragEvent) => {
      if (from === null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (over !== i) setOver(i);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (from !== null && from !== i) {
        const next = [...items];
        const [moved] = next.splice(from, 1);
        next.splice(i, 0, moved!);
        onReorder(next);
      }
      setFrom(null);
      setOver(null);
    },
    'data-drop-target': over === i && from !== null && from !== i ? 'true' : undefined,
    className: cn(over === i && from !== null && from !== i && 'ring-2 ring-focus', from === i && 'opacity-50'),
  });

  /** Spread on the drag handle (only the handle starts a drag, so inputs stay selectable). */
  const handleProps = (i: number) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      setFrom(i);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(i));
      const card = (e.currentTarget as HTMLElement).closest('[data-sortable-item]');
      if (card) e.dataTransfer.setDragImage(card, 16, 16);
    },
    onDragEnd: () => {
      setFrom(null);
      setOver(null);
    },
  });

  return { itemProps, handleProps };
}

export function DragHandle(props: React.HTMLAttributes<HTMLSpanElement> & { draggable?: boolean; label?: string }) {
  const { label = 'Sürükleyerek taşı', className, ...rest } = props;
  return (
    <span title={label} aria-hidden="true" className={cn('grid size-8 cursor-grab place-items-center rounded-sm text-subtle hover:bg-sunken hover:text-ink active:cursor-grabbing', className)} {...rest}>
      <GripVertical className="size-4" />
    </span>
  );
}
