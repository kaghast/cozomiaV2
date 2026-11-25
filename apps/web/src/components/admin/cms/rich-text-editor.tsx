'use client';

import { cn } from '@cozomia/ui';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, Redo2, Undo2, Unlink } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

/**
 * Rich text editor limited to the same node/mark allow-list the API validates
 * (packages/validation/src/rich-text.ts): headings 2–4, lists, quotes, links, bold/italic/
 * underline/strike/code. Images, tables, code blocks and raw HTML are intentionally absent.
 */
export function RichTextEditor({
  id,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string;
  value: unknown;
  onChange: (doc: unknown) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        codeBlock: false,
        link: { openOnClick: false, autolink: true, protocols: ['http', 'https', 'mailto', 'tel'], HTMLAttributes: { rel: 'noopener noreferrer' } },
      }),
    ],
    content: (value as object) ?? { type: 'doc', content: [] },
    editorProps: {
      attributes: {
        id,
        class: 'cz-prose min-h-40 px-4 py-3 focus:outline-none',
        role: 'textbox',
        'aria-multiline': 'true',
        ...(invalid ? { 'aria-invalid': 'true' } : {}),
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
      },
    },
    onUpdate: ({ editor: e }) => onChangeRef.current(e.getJSON()),
  });

  // Content replaced from outside (e.g. revision restore) → sync without breaking typing.
  useEffect(() => {
    if (!editor) return;
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(value)) editor.commands.setContent((value as object) ?? { type: 'doc', content: [] }, { emitUpdate: false });
  }, [editor, value]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            h2: e.isActive('heading', { level: 2 }),
            h3: e.isActive('heading', { level: 3 }),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            quote: e.isActive('blockquote'),
            link: e.isActive('link'),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });

  const setLink = () => {
    if (!editor) return;
    const previous = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Bağlantı adresi (https://…, /sayfa, mailto:…)', previous ?? 'https://');
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    if (!/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(url)) {
      window.alert('Bağlantı http(s)://, mailto:, tel: veya / ile başlamalı.');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };

  return (
    <div className={cn('rounded-md border bg-surface', invalid ? 'border-danger' : 'border-line-strong', 'focus-within:outline-2 focus-within:outline-focus')}>
      <div role="toolbar" aria-label="Metin biçimlendirme" className="flex flex-wrap gap-0.5 border-b border-line p-1">
        <Tool label="Kalın" active={state?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold />
        </Tool>
        <Tool label="İtalik" active={state?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <Italic />
        </Tool>
        <Sep />
        <Tool label="Başlık 2" active={state?.h2} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>
          <Heading2 />
        </Tool>
        <Tool label="Başlık 3" active={state?.h3} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>
          <Heading3 />
        </Tool>
        <Sep />
        <Tool label="Madde işaretli liste" active={state?.bullet} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <List />
        </Tool>
        <Tool label="Numaralı liste" active={state?.ordered} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
          <ListOrdered />
        </Tool>
        <Tool label="Alıntı" active={state?.quote} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>
          <Quote />
        </Tool>
        <Sep />
        <Tool label="Bağlantı ekle" active={state?.link} onClick={setLink}>
          <Link2 />
        </Tool>
        <Tool label="Bağlantıyı kaldır" disabled={!state?.link} onClick={() => editor?.chain().focus().unsetLink().run()}>
          <Unlink />
        </Tool>
        <Sep />
        <Tool label="Geri al" disabled={!state?.canUndo} onClick={() => editor?.chain().focus().undo().run()}>
          <Undo2 />
        </Tool>
        <Tool label="Yinele" disabled={!state?.canRedo} onClick={() => editor?.chain().focus().redo().run()}>
          <Redo2 />
        </Tool>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

function Tool({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn('grid size-8 place-items-center rounded-sm text-muted hover:bg-sunken hover:text-ink disabled:opacity-40 [&_svg]:size-4', active && 'bg-sunken text-ink')}
    >
      {children}
    </button>
  );
}

function Sep() {
  return <span aria-hidden="true" className="mx-1 my-1.5 w-px bg-line" />;
}
