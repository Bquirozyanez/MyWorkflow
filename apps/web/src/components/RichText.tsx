import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import DOMPurify from 'dompurify';
import { Bold, Code, Heading3, Italic, List, ListOrdered, Quote, SquareCode, Strikethrough } from 'lucide-react';
import { useMemo } from 'react';
import styles from './RichText.module.css';
import { tr } from '../i18n';

/** Muestra HTML guardado, siempre saneado. */
export function RichTextView({ html, emptyText }: { html: string; emptyText?: string }) {
  const clean = useMemo(() => DOMPurify.sanitize(html), [html]);
  if (!clean.trim() || clean === '<p></p>') return <span className="muted">{emptyText ?? ''}</span>;
  return <div className="rich" dangerouslySetInnerHTML={{ __html: clean }} />;
}

export const isEmptyHtml = (html: string) => !html.replace(/<[^>]*>/g, '').trim();

interface EditorProps {
  initialHtml?: string;
  placeholder?: string;
  onChange?: (html: string) => void;
  autoFocus?: boolean;
  minHeight?: number;
  onEditorReady?: (editor: Editor) => void;
}

export function RichTextEditor({ initialHtml = '', onChange, autoFocus, minHeight = 120, onEditorReady }: EditorProps) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] } })],
    content: initialHtml,
    autofocus: autoFocus ? 'end' : false,
    onUpdate: ({ editor }) => onChange?.(editor.isEmpty ? '' : editor.getHTML()),
    onCreate: ({ editor }) => onEditorReady?.(editor),
  });
  return (
    <div className={styles.wrap}>
      {editor && <Toolbar editor={editor} />}
      <EditorContent editor={editor} className={`rich ${styles.content}`} style={{ minHeight }} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
    }),
  });
  const chain = () => editor.chain().focus();
  const items = [
    { icon: Bold, label: tr('Negrita'), active: state.bold, run: () => chain().toggleBold().run() },
    { icon: Italic, label: tr('Cursiva'), active: state.italic, run: () => chain().toggleItalic().run() },
    { icon: Strikethrough, label: tr('Tachado'), active: state.strike, run: () => chain().toggleStrike().run() },
    { icon: Code, label: tr('Código'), active: state.code, run: () => chain().toggleCode().run() },
    { sep: true },
    { icon: Heading3, label: tr('Título'), active: state.h3, run: () => chain().toggleHeading({ level: 3 }).run() },
    { icon: List, label: tr('Lista'), active: state.bullet, run: () => chain().toggleBulletList().run() },
    { icon: ListOrdered, label: tr('Lista numerada'), active: state.ordered, run: () => chain().toggleOrderedList().run() },
    { icon: Quote, label: tr('Cita'), active: state.quote, run: () => chain().toggleBlockquote().run() },
    { icon: SquareCode, label: tr('Bloque de código'), active: state.codeBlock, run: () => chain().toggleCodeBlock().run() },
  ] as const;
  return (
    <div className={styles.toolbar}>
      {items.map((it, i) =>
        'sep' in it ? (
          <span key={i} className={styles.sep} />
        ) : (
          <button
            key={i}
            type="button"
            className={`${styles.tool} ${it.active ? styles.active : ''}`}
            title={it.label}
            aria-label={it.label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={it.run}
          >
            <it.icon size={15} />
          </button>
        )
      )}
    </div>
  );
}
